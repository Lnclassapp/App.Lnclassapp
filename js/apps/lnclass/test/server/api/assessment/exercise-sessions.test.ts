import { db, jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Access } from "@lnclass/domain/billing/entities/access"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { CopyModel } from "#contracts/assessment/exercise-sessions.ts"
import { t } from "#i18n/server.ts"
import routes from "#server/api/assessment/exercise-sessions.routes.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import {
  assignment,
  exerciseWith,
  image,
  kindQuestion,
  pairs,
  publishedEssential,
  session,
  update,
} from "../../../assessment/queries/support.ts"
import { clientFor, expectRights, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { classroomOf, opened, pupilElsewhere, pupilOf, questionOf, readCopy, reload } from "./copies-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
afterEach(() => vi.useRealTimers())

const sessions = () => db().selectFrom("exercise_sessions").orderBy("id").selectAll().execute()
const startPath = ({ public_id }: { public_id: string }) => `/api/exercises/${public_id}/sessions`
const goes = (redirect: string, flash?: object) => ({ status: 200, json: { redirect, ...(flash && { flash }) } })
const ABANDONED = { kind: "alert", message: t("assessment.exercise_sessions.show.abandoned") }

describe("démarrer", () => {
  it(
    "un exercice non assigné : une session ouverte, figée à 2 questions, puis la copie",
    inRollback(async () => {
      const { exercise, student, client } = await opened()
      const reply = await client.post(startPath(exercise), {})
      const [row, ...others] = await sessions()

      expect(others).toEqual([])
      expect(row).toMatchObject({
        student_id: student.id,
        status: "started",
        question_count: 2,
        classroom_assignment_id: null,
        kind: "standard",
      })
      expect(reply).toMatchObject(goes(`/sessions/${row?.public_id}`))
    }),
  )

  it(
    "un exercice assigné à la classe : la session est rattachée à l'assignation",
    inRollback(async () => {
      const { exercise, classroom, client } = await opened()
      const given = await assignment(classroom.id, exercise.id)
      await client.post(startPath(exercise), {})
      expect((await sessions())[0]?.classroom_assignment_id).toBe(given.id)
    }),
  )

  it(
    "reprendre ouvre la copie en cours ; recommencer l'abandonne et en ouvre une autre",
    inRollback(async () => {
      const { exercise, client, start } = await opened()
      const open = await start()
      expect(await client.post(startPath(exercise), {})).toMatchObject(goes(`/sessions/${open.public_id}`))
      // Seul « true » recommence.
      expect(await client.post(startPath(exercise), { restart: "1" })).toMatchObject(goes(`/sessions/${open.public_id}`))

      const reply = await client.post(startPath(exercise), { restart: "true" })
      const fresh = (await sessions()).find(({ status }) => status === "started")
      expect(fresh?.id).not.toBe(open.id)
      expect(reply).toMatchObject(goes(`/sessions/${fresh?.public_id}`))
      expect((await reload(open)).status).toBe("abandoned")
    }),
  )

  it(
    "brouillon, publié dans une fiche en brouillon, inconnu ou d'un autre niveau : 404 et aucune session",
    inRollback(async () => {
      const { client, exercise } = await opened()
      const { course_id } = exercise
      const draft = await exerciseWith({ status: "draft", course_id, essential_id: exercise.essential_id })
      const hidden = await exerciseWith({ essential_id: (await publishedEssential({ course_id, status: "draft" })).id })
      const elsewhere = await exerciseWith()
      for (const { public_id } of [draft, hidden, elsewhere, { public_id: "inconnu000000" }])
        expect((await client.post(startPath({ public_id }), {})).status, public_id).toBe(404)
      expect(await sessions()).toEqual([])
    }),
  )

  it(
    "période gratuite finie, sans abonnement : vers l'abonnement, rien d'écrit",
    inRollback(async () => {
      const { exercise, client } = await opened()
      const blocked = new Access({ status: "blocked", daysLeft: 0, subscribedUntil: null })
      const access = vi.spyOn(StudentAccessQuery.prototype, "call").mockResolvedValue(blocked)
      expect(await client.post(startPath(exercise), {})).toMatchObject(
        goes("/abonnement", { kind: "info", message: t("billing.subscription_required") }),
      )
      access.mockRestore()
      expect(await sessions()).toEqual([])
    }),
  )

  it(
    "les droits : l'élève seul ; sans connexion, vers la connexion",
    inRollback(async () => {
      const { exercise, start } = await opened()
      const open = await start()
      await expectRights(
        `POST ${startPath(exercise) as `/${string}`}`,
        { visitor: 401, teacher: 403, school_admin: 403, team: 403 },
        { body: {} },
      )
      await expectRights(`GET /api/sessions/${open.public_id}`, { visitor: 401, teacher: 403, school_admin: 403, team: 403, student: 403 })
      expect((await visitor().post(startPath(exercise), {})).json).toEqual({ redirect: "/login" })
      expect(await sessions()).toHaveLength(1)
    }),
  )
})

describe("la pause après 3 copies d'affilée (ADR-0115)", () => {
  const AT = new Date("2026-10-28T10:00:00Z")
  const after = (minutes: number) => new Date(AT.getTime() + minutes * 60_000)

  /** Des copies terminées à ces minutes, puis l'heure qu'il est. */
  async function paused(completions: number[], now: number) {
    vi.useFakeTimers({ toFake: ["Date"], now: after(now) })
    const given = await opened()
    for (const minute of completions)
      await session(given.student.id, given.exercise.id, { status: "completed", completed_at: after(minute) })
    const started = async () => (await sessions()).filter(({ status }) => status === "started")
    return { ...given, started }
  }

  it(
    "à 10 h 49 : retour à l'exercice sans message ; la copie ouverte reste en place et se reprend",
    inRollback(async () => {
      const { exercise, client, start, started } = await paused([0, 10, 20], 49)
      expect((await client.post(startPath(exercise), {})).json).toEqual({ redirect: `/exercises/${exercise.public_id}` })
      expect(await started()).toEqual([])

      const open = await start()
      expect((await client.post(startPath(exercise), { restart: "true" })).json).toEqual({ redirect: `/exercises/${exercise.public_id}` })
      expect((await reload(open)).status).toBe("started")
      expect(await client.post(startPath(exercise), {})).toMatchObject(goes(`/sessions/${open.public_id}`))
    }),
  )

  it.each([
    ["à 10 h 50 une copie s'ouvre", [0, 10, 20], 50],
    ["3 copies non d'affilée : pas de pause", [0, 40, 50], 55],
  ])("%s", (_title, completions, now) =>
    inRollback(async () => {
      const { exercise, client, started } = await paused(completions, now)
      await client.post(startPath(exercise), {})
      expect(await started()).toHaveLength(1)
    })(),
  )

  it(
    "la pause est propre à l'exercice",
    inRollback(async () => {
      const { exercise, client, started } = await paused([0, 10, 20], 30)
      const other = await exerciseWith({ essential_id: exercise.essential_id })
      await client.post(startPath(other), {})
      expect((await started()).map(({ exercise_id }) => exercise_id)).toEqual([other.id])
    }),
  )
})

describe("la copie", () => {
  it(
    "le sujet, le compteur et toutes les questions, sans aucune correction ni identifiant (CA-14, AS-10)",
    inRollback(async () => {
      const { exercise, client, start } = await opened({ title: "Méiose", statement: "Sujet." })
      const [first] = exercise.questions
      await update("questions", first?.id ?? 0, { explanation: "La méiose compte deux divisions.", question_type: "multiple_correct_2" })
      const open = await start()
      const reply = await client.get<CopyModel>(`/api/sessions/${open.public_id}`)

      expect(reply.status).toBe(200)
      expect(reply.json).toMatchObject({
        sessionPublicId: open.public_id,
        exercisePublicId: exercise.public_id,
        exerciseTitle: "Méiose",
        statement: "Sujet.",
        statementBlocks: [],
        figure: null,
      })
      const [one, two] = reply.json.questions
      expect([one?.expectedCount, two?.expectedCount]).toEqual([2, 1])
      expect(one?.answers.map(({ index }) => index)).toEqual([0, 1, 2, 3])
      expect(one?.answers.map(({ content }) => content).sort()).toEqual([1, 2, 3, 4].map((rank) => `Proposition ${rank}`))
      expect(Object.keys(one ?? {}).sort()).toEqual(
        [
          ...["number", "kind", "content", "answers", "items", "prompts", "image", "unit", "starter", "blanks", "expectedCount", "counted"],
          ...["hasHint", "hint"],
        ].sort(),
      )
      expect(Object.keys(one?.answers[0] ?? {}).sort()).toEqual(["blank", "content", "index"])
      expect(reply.text).not.toMatch(/correct|deux divisions|"id"|points/i)
    }),
  )

  it(
    "les sept autres types : ce qu'il faut pour remplir, jamais la réponse, le corrigé ni la grille",
    inRollback(async () => {
      const { exercise, client, start } = await opened({ title: "Devoir" }, 0)
      const ask = (type: string, answers: Parameters<typeof kindQuestion>[2], more: object = {}) =>
        kindQuestion(exercise.id, type, answers, more)
      const steps = ["Prophase", "Métaphase", "Anaphase", "Télophase"]
      const sides: [string, string][] = [
        ["3(x+1)", "3x+3"],
        ["2(x-4)", "2x-8"],
        ["5(2+x)", "10+5x"],
      ]
      await ask("fill_blank", ["Abidjan", "Babi"], { content: "La capitale est ___ ." })
      await ask("numeric", ["42,75"], { numeric_tolerance: "0.25", unit: "cm", content: "Calcule 171 ÷ 4." })
      await ask("ordering", steps)
      await ask("matching", pairs(...sides))
      await ask("select", [{ content: "parallèles", correct: false }, "alignés", { content: "proportionnelles", correct: false }], {
        points: 2,
      })
      await ask("written", [], { points: 2, starter: "Non, car…", explanation: "Corrigé secret : oui.", criteria: ["Je cite Thalès"] })
      await ask("notebook", [], { points: 2, explanation: "Corrigé du cahier." })
      const open = await start()
      const reply = await client.get<CopyModel>(`/api/sessions/${open.public_id}`)
      const [blank, numeric, ordering, matching, select, written, notebook] = reply.json.questions

      expect(reply.json.questions.map(({ kind, counted }) => [kind, counted])).toEqual([
        ["fill_blank", true],
        ["numeric", true],
        ["ordering", true],
        ["matching", true],
        ["select", true],
        ["written", false],
        ["notebook", false],
      ])
      expect([blank?.answers, numeric?.unit, numeric?.answers, written?.starter, notebook?.answers]).toEqual([
        [],
        "cm",
        [],
        "Non, car…",
        [],
      ])
      expect(ordering?.items.map(({ index }) => index)).toEqual([0, 1, 2, 3])
      expect(ordering?.items.map(({ content }) => content).sort()).toEqual([...steps].sort())
      expect(ordering?.items.map(({ content }) => content)).not.toEqual(steps)
      expect(matching?.prompts).toEqual(sides.map(([left]) => left))
      expect(matching?.items.map(({ content }) => content).sort()).toEqual(sides.map(([, right]) => right).sort())
      expect(matching?.items.map(({ content }) => content)).not.toEqual(sides.map(([, right]) => right))
      expect(select?.answers.map(({ index }) => index)).toEqual([0, 1, 2])
      expect(reply.text).not.toMatch(/Abidjan|Babi|42[,.]75|0[,.]25|Corrigé|Je cite Thalès|"points"|"id"/)
    }),
  )

  it(
    "les cases d'une phrase, l'image d'une question et la figure citée ; une clé introuvable n'affiche rien",
    inRollback(async () => {
      const { exercise, client, start } = await opened({ title: "Thalès" }, 1)
      const blanks = [
        { content: "3", blank: 0 },
        { content: "4", blank: 1 },
      ]
      const numeric = await kindQuestion(exercise.id, "numeric", blanks, { content: "AN = ___  MN = ___" })
      const drawn = await image(numeric.id, "Une pile reliée à une lampe")
      const open = await start()
      expect((await readCopy(client, open)).figure).toBeNull()

      const figure = {
        key: "triangle-thales",
        kind: "geometry",
        description: "Un triangle ABC rectangle en A.",
        params: {
          points: [
            { id: "A", x: 0, y: 0 },
            { id: "B", x: 8, y: 0 },
            { id: "C", x: 0, y: 6 },
          ],
          segments: [
            ["A", "B"],
            ["B", "C"],
            ["C", "A"],
          ],
        },
        controls: [],
      }
      await update("courses", exercise.course_id, { figures: jsonb([figure]) })
      await update("exercises", exercise.id, { figure_key: "inconnue" })
      expect((await readCopy(client, open)).figure).toBeNull()

      await update("exercises", exercise.id, { figure_key: "triangle-thales" })
      const copy = await readCopy(client, open)
      expect(copy.figure).toMatchObject({ kind: "geometry", description: "Un triangle ABC rectangle en A." })
      expect(copy.figure).not.toHaveProperty("key")
      expect(questionOf(copy, 1).image).toBeNull()
      expect(questionOf(copy, 2)).toMatchObject({
        blanks: 2,
        image: { publicId: drawn.public_id, alt: "Une pile reliée à une lampe", width: 64, height: 48 },
      })
    }),
  )

  it(
    "le sujet en blocs part tel quel ; une forme inattendue vaut « sans bloc »",
    inRollback(async () => {
      const { exercise, client, start } = await opened()
      const open = await start()
      for (const [stored, sent] of [
        [[{ type: "paragraph", text: "On observe." }], [{ type: "paragraph", text: "On observe." }]],
        [[], []],
        [{ type: "paragraph" }, []],
      ]) {
        await update("exercises", exercise.id, { statement_blocks: jsonb(stored as object) })
        expect((await readCopy(client, open)).statementBlocks).toEqual(sent)
      }
    }),
  )

  it(
    "la session d'un autre élève : 403, sans rien en montrer ; inconnue : 404",
    inRollback(async () => {
      const { client, classroom, start } = await opened()
      const other = await start((await pupilOf(classroom.id)).id)
      const reply = await client.get(`/api/sessions/${other.public_id}`)
      expect([reply.status, reply.text]).toEqual([403, '{"error":"forbidden"}'])
      expect((await client.get("/api/sessions/inconnu000000")).status).toBe(404)
    }),
  )

  it(
    "terminée, elle mène au résultat ; abandonnée, à l'exercice",
    inRollback(async () => {
      const { exercise, student, client } = await opened()
      const completed = await session(student.id, exercise.id, { status: "completed", score_percent: 50 })
      const abandoned = await session(student.id, exercise.id, { status: "abandoned" })
      expect(await client.get(`/api/sessions/${completed.public_id}`)).toMatchObject(goes(`/sessions/${completed.public_id}/result`))
      expect(await client.get(`/api/sessions/${abandoned.public_id}`)).toMatchObject(goes(`/exercises/${exercise.public_id}`, ABANDONED))
    }),
  )

  it(
    "un exercice de toute la leçon s'ouvre au bon niveau ; 404 à un autre niveau",
    inRollback(async () => {
      const course = await create("courses", { status: "published" })
      const lesson = await exerciseWith({ essential_id: null, course_id: course.id, title: "Bilan" })
      const pupil = await pupilOf((await classroomOf(course.id)).id)
      const elsewhere = await pupilElsewhere()
      const [own, foreign] = [await session(pupil.id, lesson.id), await session(elsewhere.id, lesson.id)]
      expect((await readCopy(await clientFor(pupil), own)).questions).toHaveLength(2)
      expect((await (await clientFor(elsewhere)).get(`/api/sessions/${foreign.public_id}`)).status).toBe(404)
    }),
  )
})
