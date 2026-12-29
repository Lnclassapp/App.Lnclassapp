import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { Access } from "@lnclass/domain/billing/entities/access"
import pg from "pg"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import routes from "#server/api/assessment/sheet-checks.routes.ts"
import { AssignmentScores } from "#server/infrastructure/assessment/queries/assignment-scores.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { assignment, done, kindQuestion, update } from "../../../assessment/queries/support.ts"
import { createCourse, createEssential, exerciseOf } from "../../../catalog/queries/support.ts"
import { clientFor, events, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { classroomOf, pupilElsewhere, pupilOf } from "./copies-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => setQueue({ enqueue: async () => true }))
afterEach(() => {
  setQueue(null)
  vi.restoreAllMocks()
})

const refusal = (code: string, given: object = {}) => ({ status: 422, json: { errors: {}, code, resumeAt: null, lines: [], ...given } })
const pathOf = ({ public_id }: { public_id: string }) => `/api/exercises/${public_id}/sheet_check`
/** La feuille poste le numéro de la question et le rang de la proposition, dans l'ordre des positions (la bonne est la première). */
const answers = (right = 5, questions = 5) =>
  Object.fromEntries(Array.from({ length: questions }, (_, index) => [index + 1, { display_order: [index < right ? "0" : "1"] }]))

async function setup(questions = 5) {
  const course = await createCourse()
  const notion = await createEssential(course)
  const exercise = await exerciseOf(notion, { questions })
  const classroom = await classroomOf(course.id)
  const student = await pupilOf(classroom.id)
  const client = await clientFor(student)
  const post = (body?: object, on = exercise) => client.post<{ redirect?: string }>(pathOf(on), body)
  const check = (body: object = {}, right = 5) => post({ copy: { answers: answers(right) }, ...body })
  const sessions = () => db().selectFrom("exercise_sessions").selectAll().orderBy("id").execute()
  const last = async () => {
    const session = (await sessions()).at(-1)
    if (!session) throw new Error("une copie attendue")
    return session
  }
  /** Rien n'est écrit par un refus. */
  const unwritten = async (work: () => Promise<unknown>) => {
    const before = await sessions()
    await work()
    expect(await sessions()).toEqual(before)
  }
  return { course, notion, exercise, classroom, student, client, post, check, sessions, last, unwritten }
}
type Context = Awaited<ReturnType<typeof setup>>
const withSheet = (test: (context: Context) => Promise<void>, questions?: number) => inRollback(async () => test(await setup(questions)))
const resultOf = ({ public_id }: { public_id: string }, query: string) => ({ redirect: `/sessions/${public_id}/result?${query}` })

describe("vérifier sa réponse", () => {
  it(
    "4 justes sur 5 : une copie terminée, puis sa page de résultat (CA-3)",
    withSheet(async ({ check, last, sessions }) => {
      const reply = await check({}, 4)
      const session = await last()
      expect(session).toMatchObject({ status: "completed", correct_count: 4, question_count: 5 })
      expect(reply).toMatchObject({ status: 200, json: resultOf(session, "return_to=sheet") })
      expect(await sessions()).toHaveLength(1)
    }),
  )

  it(
    "l'ancre de la feuille va à la page de résultat ; une autre forme n'y va pas",
    withSheet(async ({ check, last, notion }) => {
      const good = await check({ sheet: `notion-${notion.slug}` })
      expect(good.json).toEqual(resultOf(await last(), `return_to=sheet&sheet=notion-${notion.slug}`))
      const bad = await check({ sheet: "../admin" })
      expect(bad.json).toEqual(resultOf(await last(), "return_to=sheet"))
    }),
  )
  it(
    "une ancre en liste n'est pas lue ; « class » est le seul autre retour, jamais une adresse",
    withSheet(async ({ check, last }) => {
      const list = await check({ sheet: ["sujet-1"], return_to: "https://exemple.org/" })
      expect(list.json).toEqual(resultOf(await last(), "return_to=sheet"))
      const back = await check({ return_to: "class", sheet: "devoir-abc123" })
      expect(back.json).toEqual(resultOf(await last(), "return_to=class&sheet=devoir-abc123"))
    }),
  )

  it(
    "la copie compte comme n'importe quelle copie : note, tentatives, événement",
    withSheet(async ({ check, last, student }) => {
      await check()
      const session = await last()
      expect(session.score_percent).toBe(100)
      const attempts = db().selectFrom("question_attempts").where("exercise_session_id", "=", session.id).where("correct", "=", true)
      expect(await attempts.selectAll().execute()).toHaveLength(5)
      expect((await events("exercise_completed")).map(({ user_id }) => user_id)).toEqual([student.id])
    }),
  )

  it(
    "sans copie, ou avec des réponses qui ne sont pas des champs : lue vide, aucune bonne réponse",
    withSheet(async ({ post, sessions }) => {
      for (const body of [undefined, { copy: "x" }, { copy: { answers: "x" } }]) expect((await post(body)).json.redirect).toBeDefined()
      expect((await sessions()).map(({ status, correct_count }) => [status, correct_count])).toEqual(Array(3).fill(["completed", 0]))
    }),
  )
  it(
    "un champ de réponse qui n'est pas un ensemble de champs est lu vide",
    withSheet(async ({ post, sessions }) => {
      expect((await post({ copy: { answers: { 1: "x" } } })).status).toBe(200)
      expect((await sessions()).map(({ correct_count }) => correct_count)).toEqual([0])
    }),
  )
})

describe("les refus, dits dans l'exercice, sans rien écrire", () => {
  it(
    "la pause de 3 copies d'affilée : l'heure de reprise (CA-5)",
    withSheet(async ({ check, student, exercise, unwritten }) => {
      const at = new Date(Date.now() - 5 * 60_000)
      for (let index = 0; index < 3; index += 1) await done(student.id, exercise.id, 100, { completed_at: at })
      await unwritten(async () => {
        const reply = await check()
        expect(reply).toMatchObject(refusal("paused", { resumeAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/) }))
      })
    }),
  )

  it(
    "un exercice archivé après l'ouverture de la page (CA-10)",
    withSheet(async ({ check, exercise, unwritten }) => {
      await update("exercises", exercise.id, { status: "archived", archived_at: new Date() })
      await unwritten(async () => expect(await check()).toMatchObject(refusal("archived")))
    }),
  )

  it(
    "une panne : « Réessaie », et l'erreur est signalée avec son contexte (CA-10)",
    withSheet(async ({ check, exercise, student }) => {
      const outage = Object.assign(new pg.DatabaseError("panne", 5, "error"), { code: "57P01" })
      vi.spyOn(ExerciseSessionRepository.prototype, "start").mockRejectedValue(outage)
      const report = vi.spyOn(errorReporter, "report").mockReturnValue()
      expect(await check()).toMatchObject(refusal("failed"))
      const context = { user_id: student.id, exercise_public_id: exercise.public_id, assignment_public_id: null }
      expect(report.mock.calls).toEqual([[outage, { handled: true, severity: "error", source: "sheet_check", context }]])
    }),
  )
  it(
    "un bogue n'est pas une panne : 500",
    withSheet(async ({ check }) => {
      vi.spyOn(console, "error").mockReturnValue()
      vi.spyOn(ExerciseSessionRepository.prototype, "start").mockRejectedValue(new TypeError("bogue"))
      expect((await check()).status).toBe(500)
    }),
  )

  it(
    "une copie déjà enregistrée par une autre requête : « Réessaie », rien n'est écrit",
    withSheet(async ({ check, unwritten }) => {
      vi.spyOn(ExerciseSessionRepository.prototype, "recordCopy").mockResolvedValue("duplicate")
      await unwritten(async () => expect(await check()).toMatchObject(refusal("failed")))
    }),
  )

  it(
    "un nombre attendu : la question est nommée (R1)",
    withSheet(async ({ post, exercise, unwritten }) => {
      await kindQuestion(exercise.id, "numeric", ["4"])
      const lines = ["Question a : écris un nombre, par exemple -3,5."]
      await unwritten(async () =>
        expect(await post({ copy: { answers: { 1: { response_text: "abc" } } } })).toMatchObject(refusal("invalid_copy", { lines })),
      )
    }, 0),
  )

  it(
    "un QCM à deux bonnes réponses : coché à moitié, le nombre à cocher ; bien coché, la page de résultat",
    withSheet(async ({ post, exercise, unwritten }) => {
      await twoRights(exercise)
      const body = (last: string[]) => ({ copy: { answers: { ...answers(4, 4), 5: { display_order: last } } } })
      const lines = ["Question e : coche 2 réponses."]
      await unwritten(async () => expect(await post(body(["0"]))).toMatchObject(refusal("invalid_copy", { lines })))
      expect((await post(body(["0", "1"]))).json.redirect).toMatch(/result/)
    }, 4),
  )

  it(
    "deux questions fautives : une ligne par question, dans l'ordre",
    withSheet(async ({ post, exercise }) => {
      await twoRights(exercise)
      await kindQuestion(exercise.id, "numeric", ["4"])
      const lines = ["Question e : coche 2 réponses.", "Question f : écris un nombre, par exemple -3,5."]
      const posted = { ...answers(5, 5), 6: { response_text: "abc" } }
      expect(await post({ copy: { answers: posted } })).toMatchObject(refusal("invalid_copy", { lines }))
    }, 4),
  )

  it(
    "une question inconnue : la copie entière ne se lit pas, sans ligne",
    withSheet(async ({ post, unwritten }) => {
      await unwritten(async () =>
        expect(await post({ copy: { answers: { 999999: { display_order: ["0"] } } } })).toMatchObject(refusal("invalid_copy")),
      )
    }),
  )

  it(
    "accès fermé : vers l'abonnement",
    withSheet(async ({ check, unwritten }) => {
      vi.spyOn(StudentAccessQuery.prototype, "call").mockResolvedValue(
        new Access({ status: "blocked", daysLeft: 0, subscribedUntil: null }),
      )
      await unwritten(async () => expect((await check()).json.redirect).toBe("/abonnement"))
    }),
  )
})
const twoRights = (exercise: { id: number }) =>
  kindQuestion(
    exercise.id,
    "multiple_correct_2",
    [1, 2, 3, 4].map((rank) => ({ content: `Proposition ${rank}`, correct: rank <= 2 })),
  )

describe("rendre à l'enseignant (CA-16, CA-17)", () => {
  it(
    "un devoir à rendre ne se vérifie pas depuis la leçon ; déjà rendu, il se vérifie de nouveau",
    withSheet(async ({ check, classroom, exercise, student, unwritten }) => {
      const given = await assignment(classroom.id, exercise.id)
      await unwritten(async () => expect(await check()).toMatchObject(refusal("assigned_pending")))
      await done(student.id, exercise.id, 100, { classroom_assignment_id: given.id })
      expect((await check()).json.redirect).toMatch(/return_to=sheet$/)
    }),
  )

  it(
    "la copie rendue est rattachée au devoir ; refaite, elle ne l'est pas : l'enseignant garde la première",
    withSheet(async ({ check, classroom, exercise, student, last, sessions }) => {
      const given = await assignment(classroom.id, exercise.id)
      const reply = await check({ assignment_public_id: given.public_id, sheet: "devoir-abc123" }, 4)
      const handedIn = await last()
      expect(reply.json).toEqual(resultOf(handedIn, "return_to=class&sheet=devoir-abc123"))
      const scores = async () => (await AssignmentScores.for({ classroomId: classroom.id, assignmentIds: [given.id] })).get(given.id)
      expect(await scores()).toMatchObject([{ studentId: student.id, scores: [80] }])

      expect((await check()).status).toBe(200)
      expect((await sessions()).map((session) => session.classroom_assignment_id)).toEqual([given.id, null])
      expect(await scores()).toMatchObject([{ bestSessionId: handedIn.id }])
    }),
  )

  it(
    "rendre un devoir déjà rendu : « Ce devoir n'est plus à rendre », sans copie",
    withSheet(async ({ check, classroom, exercise, unwritten }) => {
      const { public_id } = await assignment(classroom.id, exercise.id)
      await check({ assignment_public_id: public_id })
      await unwritten(async () => expect(await check({ assignment_public_id: public_id })).toMatchObject(refusal("assignment_closed")))
    }),
  )

  it(
    "le devoir d'une autre classe, d'un autre exercice ou inconnu : 403 ; un devoir en liste n'est pas lu",
    withSheet(async ({ check, course, notion, classroom, exercise, unwritten }) => {
      const elsewhere = await assignment((await classroomOf(course.id)).id, exercise.id)
      const another = await assignment(classroom.id, (await exerciseOf(notion)).id)
      await unwritten(async () => {
        for (const id of [elsewhere.public_id, another.public_id, "InConnu0000000"])
          expect((await check({ assignment_public_id: id })).status, id).toBe(403)
      })
      expect((await check({ assignment_public_id: [another.public_id] })).json.redirect).toMatch(/return_to=sheet$/)
    }),
  )
})

describe("caractère nul", () => {
  it(
    "dans une réponse ou dans le devoir : 422 dans l'exercice, jamais 500 ; aucune copie",
    withSheet(async ({ check, unwritten }) => {
      await unwritten(async () => {
        const reply = await check({ copy: { answers: { 1: { response_text: "a\u0000b" } } } })
        expect(reply).toMatchObject({ status: 422, json: { code: "invalid_copy" } })
      })
      expect((await check({ assignment_public_id: "a\u0000b" })).status).toBe(422)
    }),
  )
})

describe("droits", () => {
  it(
    "sans compte 401 ; élève d'un autre niveau 404 ; adultes 403 ; aucune copie",
    withSheet(async ({ exercise, sessions }) => {
      const route = `POST ${pathOf(exercise) as `/${string}`}` as const
      await expectRights(route, { visitor: 401, student: 404, teacher: 403, school_admin: 403, team: 403 })
      const outsider = await clientFor(await pupilElsewhere())
      expect((await outsider.post(pathOf(exercise), { copy: { answers: answers() } })).status).toBe(404)
      expect(await sessions()).toEqual([])
    }),
  )
  it(
    "un exercice inconnu : 404",
    withSheet(async ({ client }) => {
      expect((await client.post(pathOf({ public_id: "InConnu0000000" }), {})).status).toBe(404)
    }),
  )
})
