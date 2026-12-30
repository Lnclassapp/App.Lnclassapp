import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { SessionResultModel } from "#contracts/assessment/session-results.ts"
import routes from "#server/api/assessment/session-results.routes.ts"
import { config, configure } from "#server/config.ts"
import {
  assignment,
  attempt,
  deliverPack,
  done,
  exerciseWith,
  gap,
  kindQuestion,
  pairs,
  publishedEssential,
  recordMedal,
  respond,
  type Session,
  session,
  update,
} from "../../../assessment/queries/support.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { classroomOf, opened, pupilOf } from "./copies-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
afterEach(() => {
  vi.useRealTimers()
  configure(null)
})

const MINUTE = 60_000
const clock = (at: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) })
const later = (minutes = 1) => vi.setSystemTime(Date.now() + minutes * MINUTE)
const path = ({ public_id }: Pick<Session, "public_id">, query = "") => `/api/sessions/${public_id}/result${query}`
const read = async (client: Client, on: Pick<Session, "public_id">, query = ""): Promise<SessionResultModel> => {
  const { status, json } = await client.get<SessionResultModel>(path(on, query))
  expect(status).toBe(200)
  return json
}

/** « Méiose », deux questions : la première fausse, la seconde juste, 10/20 ; l'élève Mariam et l'enseignant de sa classe. */
async function setup() {
  clock("2026-10-20T08:00:00Z")
  const essential = await publishedEssential()
  await update("essentials", essential.id, { name: "Division cellulaire" })
  const set = await opened({ title: "Méiose", essential_id: essential.id })
  const { exercise, student, classroom } = set
  await update("users", student.id, { first_name: "Mariam", last_name: "Traoré" })
  const [first = 0, second = 0] = exercise.questions.map(({ id }) => id)
  await update("questions", first, { content: "Combien de cellules ?", explanation: "Quatre cellules filles." })
  const { slug } = await db().selectFrom("courses").select("slug").where("id", "=", exercise.course_id).executeTakeFirstOrThrow()

  const complete = async (
    score: number,
    { firstCorrect = true, ...attributes }: { firstCorrect?: boolean } & Parameters<typeof done>[3] = {},
  ) => {
    const copy = await done(student.id, exercise.id, score, attributes)
    await attempt(copy, { questionId: first, correct: firstCorrect })
    await attempt(copy, { questionId: second })
    return recordMedal(copy)
  }
  const copy = await complete(50, { firstCorrect: false })
  const teacher = async () => clientFor(await teacherOf({ school: { id: classroom.school_id }, classrooms: [classroom] }))
  return { ...set, essential, first, second, slug, complete, copy, teacher }
}

describe("qui lit le résultat", () => {
  it(
    "l'élève, l'enseignant d'une classe active et l'équipe ; ni un autre élève ni un autre enseignant",
    inRollback(async () => {
      const { copy, client, teacher, classroom, exercise } = await setup()
      const written = await kindQuestion(exercise.id, "written", [], { explanation: "Corrigé secret." })
      await respond(copy, written.id, { response_text: "Texte secret de Mariam" })
      for (const reader of [client, await teacher(), await signInAs("team")]) expect((await reader.get(path(copy))).status).toBe(200)
      const school = { id: classroom.school_id }
      const nextRoom = await create("classrooms", { school_id: school.id })
      // Le collègue d'à côté enseigne dans la même école, pas dans la classe de l'élève.
      const colleague = await clientFor(await teacherOf({ school, classrooms: [nextRoom] }))
      const strangers = [await clientFor(await pupilOf(classroom.id)), await signInAs("teacher"), colleague]
      for (const stranger of strangers) {
        const { status, text } = await stranger.get(path(copy))
        expect(status).toBe(403)
        expect(text).not.toMatch(/Méiose|Proposition|secret|Mariam/)
      }
      expect((await visitor().get(path(copy))).status).toBe(401)
      expect((await client.get(path({ public_id: "inconnue" }))).status).toBe(404)
    }),
  )

  it(
    "copie en cours ou abandonnée : l'élève retourne à sa copie ; l'enseignant et l'équipe, 404",
    inRollback(async () => {
      const { client, teacher, student, exercise } = await setup()
      for (const status of ["abandoned", "started"]) {
        const copy = await session(student.id, exercise.id, { status })
        await attempt(copy)
        const reply = await client.get(path(copy))
        expect(reply).toMatchObject({ status: 200, json: { redirect: `/sessions/${copy.public_id}` } })
        expect(reply.text).not.toMatch(/Quatre cellules|Proposition/)
        for (const reader of [await teacher(), await signInAs("team")]) expect((await reader.get(path(copy))).status).toBe(404)
      }
    }),
  )

  it(
    "un exercice hors du niveau de l'élève n'est plus lu par lui ; l'enseignant, si",
    inRollback(async () => {
      const { client, teacher, copy, classroom } = await setup()
      const reader = await teacher()
      await update("classrooms", classroom.id, { level_id: (await create("levels")).id })
      expect((await client.get(path(copy))).status).toBe(404)
      expect((await reader.get(path(copy))).status).toBe(200)
    }),
  )
})

describe("l'élève", () => {
  it(
    "sa note, sa médaille, sa réponse, la bonne et l'explication ; ni pourcentage, ni identifiant, ni ce que lit l'enseignant",
    inRollback(async () => {
      const { copy, client, exercise, essential, slug, student } = await setup()
      const { json, text } = await client.get<SessionResultModel>(path(copy))
      expect(json).toMatchObject({
        sessionPublicId: copy.public_id,
        exercise: { publicId: exercise.public_id, title: "Méiose" },
        courseSlug: slug,
        essential: { slug: essential.slug, name: "Division cellulaire" },
        gradeOn20: 10,
        badgeLevel: "bronze",
        appreciation: "fair",
        weakNumbers: [1],
        manualPoints: 0,
        isPerfect: false,
        canRestart: true,
        isRevealed: true,
        reader: null,
        owner: { cheer: "error", progress: null, gapOutcome: null, resumeAt: null, returnTo: null, sheet: null, invitation: null },
      })
      const [first, second] = json.review
      expect(first).toMatchObject({ number: 1, verdict: "wrong", content: "Combien de cellules ?", explanation: "Quatre cellules filles." })
      expect(first?.answers.map(({ selected, correct }) => [selected, correct])).toEqual(
        expect.arrayContaining([
          [true, false],
          [false, true],
        ]),
      )
      expect(first?.answers).toHaveLength(4)
      expect(second).toMatchObject({ verdict: "correct" })
      expect(second?.answers.filter(({ selected, correct }) => selected && correct)).toHaveLength(1)
      expect(text).not.toMatch(/"id"|score|percent|Mariam/i)
      expect(await events("correction_opened")).toMatchObject([{ user_id: student.id }])
      await client.get(path(copy))
      expect(await events("correction_opened")).toHaveLength(1)
    }),
  )

  it(
    "la note, la médaille et le ton suivent le score ; 68 % se lit 14/20 (ADR-0106)",
    inRollback(async () => {
      const { copy, client } = await setup()
      const cases = [
        [20, 4, "bronze", "needs_work", "error"],
        [40, 8, "bronze", "needs_work", "error"],
        [67, 13, "bronze", "good", "error"],
        [68, 14, "silver", "good", "success"],
        [70, 14, "silver", "good", "success"],
        [80, 16, "gold", "very_good", "success"],
        [98, 20, "gold", "very_good", "success"],
        [100, 20, "diamond", "very_good", "success"],
      ] as const
      for (const [score, grade, level, headline, cheer] of cases) {
        await update("exercise_sessions", copy.id, { score_percent: score })
        const { gradeOn20, badgeLevel, appreciation, owner, isPerfect } = await read(client, copy)
        expect([score, gradeOn20, badgeLevel, appreciation, owner?.cheer, isPerfect]).toEqual([
          score,
          grade,
          level,
          headline,
          cheer,
          score === 100,
        ])
      }
    }),
  )

  it(
    "rien de corrigé automatiquement : pas de note inventée",
    inRollback(async () => {
      const { copy, client, exercise } = await setup()
      expect((await read(client, copy)).gradeOn20).toBe(10)
      for (const { id } of exercise.questions) await update("questions", id, { question_type: "written" })
      expect((await read(client, copy)).gradeOn20).toBeNull()
    }),
  )

  it(
    "« Nouvelle médaille ! » : la copie qui l'a gagnée, dès 48 % ; un Or qui refait à 20 % lit Bronze",
    inRollback(async () => {
      const { copy, client, complete } = await setup()
      await update("exercise_sessions", copy.id, { score_percent: 48 })
      expect((await read(client, copy)).earnedNow).toBe(true)
      await update("exercise_sessions", copy.id, { score_percent: 47 })
      expect((await read(client, copy)).earnedNow).toBe(false)
      later()
      await complete(80)
      later()
      expect(await read(client, await complete(20, { firstCorrect: false }))).toMatchObject({ badgeLevel: "bronze", earnedNow: false })
    }),
  )

  it(
    "une question sans réponse le dit ; l'explication reste",
    inRollback(async () => {
      const { copy, client, first } = await setup()
      await db().deleteFrom("question_attempts").where("question_id", "=", first).execute()
      await respond(copy, first, { unanswered: true })
      const { review } = await read(client, copy)
      expect(review[0]).toMatchObject({ verdict: "unanswered", explanation: "Quatre cellules filles." })
      expect(review[0]?.answers.some(({ selected }) => selected)).toBe(false)
      expect(review[0]?.answers.filter(({ correct }) => correct)).toHaveLength(1)
    }),
  )

  it(
    "réponse rédigée et cahier : à comparer, jamais en cause ; leurs points à part",
    inRollback(async () => {
      const { copy, client, exercise, teacher } = await setup()
      const written = await kindQuestion(exercise.id, "written", [], {
        points: "4",
        criteria: ["Je cite"],
        explanation: "Corrigé.",
      } as never)
      await respond(copy, written.id, { response_text: "Non, car <b>AM</b>" })
      const empty = await kindQuestion(exercise.id, "written", [])
      await respond(copy, empty.id, { unanswered: true })
      await kindQuestion(exercise.id, "notebook", [], { points: "2" } as never)
      const mine = await read(client, copy)
      expect(mine).toMatchObject({ weakNumbers: [1], manualPoints: 7, reader: null })
      expect(mine.review.slice(2)).toMatchObject([
        { kind: "written", verdict: "compare", responseText: "Non, car <b>AM</b>", criteria: ["Je cite"], explanation: "Corrigé." },
        { kind: "written", verdict: "compare", responseText: null },
        { kind: "notebook", verdict: "compare" },
      ])
      expect((await read(await teacher(), copy)).review[2]?.responseText).toBe("Non, car <b>AM</b>")
    }),
  )

  it(
    "la solution de chaque type",
    inRollback(async () => {
      const { client, student, essential } = await setup()
      const cases = [
        [
          "fill_blank",
          ["Abidjan", "Yamoussoukro"],
          {},
          { response_text: "Paris" },
          { responseText: "Paris", solution: ["Abidjan", "Yamoussoukro"] },
        ],
        [
          "ordering",
          ["Premier", "Deuxième"],
          {},
          "reversed",
          { answers: [{ content: "Deuxième" }, { content: "Premier" }], solution: ["Premier", "Deuxième"] },
        ],
        [
          "matching",
          pairs(["chat", "miaou"], ["chien", "aboie"]),
          {},
          "reversed",
          {
            pairs: [
              { left: "chat", right: "aboie" },
              { left: "chien", right: "miaou" },
            ],
            solution: ["chat → miaou", "chien → aboie"],
          },
        ],
        ["numeric", ["4,8"], { unit: "cm" }, { response_text: "5" }, { responseText: "5", unit: "cm", solution: ["4,8"] }],
        [
          "select",
          ["Juste", { content: "Fausse", correct: false }],
          {},
          "last",
          {
            answers: [
              { content: "Juste", correct: true, selected: false },
              { content: "Fausse", correct: false, selected: true },
            ],
          },
        ],
      ] as const
      for (const [type, answers, attributes, given, expected] of cases) {
        const exercise = await exerciseWith({ essential_id: essential.id }, 0)
        const question = await kindQuestion(exercise.id, type, [...answers], attributes)
        const copy = await done(student.id, exercise.id, 0)
        const ids = given === "reversed" ? [...question.ids].reverse() : given === "last" ? question.ids.slice(-1) : []
        await respond(copy, question.id, { selected_answer_ids: ids, ...(typeof given === "object" && given) })
        const [shown] = (await read(client, copy)).review
        const sorted =
          shown &&
          (type === "select" ? { ...shown, answers: [...shown.answers].sort((one, two) => two.content.localeCompare(one.content)) } : shown)
        expect(sorted, type).toMatchObject(expected)
      }
    }),
  )
})

describe("le progrès", () => {
  it.each<[string, number[], object | null]>([
    ["30 puis 90", [30, 90], { trend: "progress", firstGrade: 6, bestGrade: 18, currentGrade: 18, currentMedal: "gold" }],
    ["60 puis 60", [60, 60], { trend: "stagnant" }],
    ["80 puis 80", [80, 80], { trend: "stable", currentMedal: "gold" }],
    ["30, 90 puis 40", [30, 90, 40], { trend: "decline", firstGrade: 6, bestGrade: 18, currentGrade: 8 }],
    ["une seule copie", [30], null],
  ])("%s", (_, [first = 0, ...scores], expected) =>
    inRollback(async () => {
      const { copy, client, complete, teacher } = await setup()
      await update("exercise_sessions", copy.id, { score_percent: first })
      let last = copy
      for (const score of scores) {
        later()
        last = await complete(score)
      }
      const { owner } = await read(client, last)
      if (expected) expect(owner?.progress).toMatchObject(expected)
      else expect(owner?.progress).toBeNull()
      expect((await read(await teacher(), last)).owner).toBeNull()
    })(),
  )

  it(
    "une remédiation compte ; une copie presque vide n'a ni médaille ni note, la première médaille est fêtée",
    inRollback(async () => {
      const { client, student, essential, copy, complete } = await setup()
      await update("exercise_sessions", copy.id, { score_percent: 25 })
      const opening = await gap(student.id, essential.id, { source_session_id: copy.id })
      later()
      expect((await read(client, await complete(75, { knowledge_gap_id: opening.id }))).owner?.progress).toMatchObject({
        trend: "progress",
        firstGrade: 5,
        currentGrade: 15,
        currentMedal: "silver",
      })

      const exercise = await exerciseWith({ essential_id: essential.id }, 5)
      const answered = async (count: number, score: number) => {
        later(40)
        const made = await done(student.id, exercise.id, score)
        for (const { id } of exercise.questions.slice(0, count)) await attempt(made, { questionId: id })
        return made
      }
      await answered(1, 0)
      const [sparse, gold, same, again] = [await answered(1, 20), await answered(5, 80), await answered(5, 80), await answered(1, 20)]
      expect(await read(client, sparse)).toMatchObject({
        badgeLevel: null,
        gradeOn20: null,
        owner: { progress: { firstGrade: null, bestGrade: null, currentGrade: null } },
      })
      expect((await read(client, gold)).owner?.progress).toMatchObject({ medalDebut: true, firstGrade: 16, currentMedal: "gold" })
      expect((await read(client, same)).owner?.progress).toMatchObject({ medalDebut: false, currentMedal: "gold", firstGrade: 16 })
      expect((await read(client, again)).owner?.progress).toMatchObject({ currentMedal: null, currentGrade: null, bestGrade: 16 })
    }),
  )
})

describe("la fiche à revoir", () => {
  it(
    "ouverte, encore à revoir, levée ; relue après une autre levée, rien ; jamais pour qui lit la copie",
    inRollback(async () => {
      const { client, copy, student, essential, complete, teacher } = await setup()
      await update("exercise_sessions", copy.id, { score_percent: 30 })
      const opening = await gap(student.id, essential.id, { source_session_id: copy.id })
      later()
      const short = await complete(74, { knowledge_gap_id: opening.id })
      expect((await read(client, copy)).owner?.gapOutcome).toBe("opened")
      expect(await read(client, short)).toMatchObject({ badgeLevel: "silver", owner: { gapOutcome: "still_pending" } })
      later()
      const lifting = await complete(80, { knowledge_gap_id: opening.id })
      await update("knowledge_gaps", opening.id, { status: "remediated", resolved_at: new Date(), resolved_by_session_id: lifting.id })
      expect((await read(client, lifting)).owner).toMatchObject({ gapOutcome: "lifted", proposedExercise: null })
      expect((await read(client, short)).owner?.gapOutcome).toBeNull()
      for (const reader of [await teacher(), await signInAs("team")]) expect((await read(reader, lifting)).owner).toBeNull()
    }),
  )

  it(
    "l'exercice de la fiche est proposé, tant qu'elle est à revoir",
    inRollback(async () => {
      const { client, copy, student, essential } = await setup()
      const other = await exerciseWith({ essential_id: essential.id, exercise_type: "fixation" }, 1)
      await gap(student.id, essential.id, { source_session_id: copy.id })
      expect((await read(client, copy)).owner).toMatchObject({ gapOutcome: "opened", proposedExercise: other.public_id })
    }),
  )
})

describe("refaire ou continuer", () => {
  it(
    "la feuille d'où il vient : le suivant non fait, puis plus rien ; une feuille inconnue ou sans l'exercice",
    inRollback(async () => {
      const { client, copy, student, essential, exercise, teacher } = await setup()
      const [second, third] = [await exerciseWith({ essential_id: essential.id }, 1), await exerciseWith({ essential_id: essential.id }, 1)]
      const anchor = `notion-${essential.slug}`
      const sheet = async (name: string, reader = client) => (await read(reader, copy, `?return_to=sheet&sheet=${name}`)).owner?.sheet
      const found = (next: string | null) => ({ anchor, isFound: true, next })
      const move = (one: { id: number }, position: number) => update("exercises", one.id, { position })
      await move(exercise, 11)
      await move(second, 12)
      await move(third, 13)
      expect(await sheet(anchor)).toEqual(found(second.public_id))
      // Le suivant est fait : le premier non fait, même avant.
      await move(exercise, 14)
      await done(student.id, third.id, 50)
      expect(await sheet(anchor)).toEqual(found(second.public_id))
      await done(student.id, second.id, 50)
      expect(await sheet(anchor)).toEqual(found(null))

      expect(await sheet("notion-disparue")).toEqual({ anchor: "notion-disparue", isFound: false, next: null })
      const other = await publishedEssential({ course_id: exercise.course_id })
      await exerciseWith({ essential_id: other.id }, 1)
      expect(await sheet(`notion-${other.slug}`)).toMatchObject({ isFound: false })
      expect(await sheet("Pas%20une%20ancre")).toBeNull()
      expect((await read(client, copy, `?return_to=ailleurs&sheet=${anchor}`)).owner).toMatchObject({ returnTo: null, sheet: null })
      expect((await read(client, copy, "?return_to=sheet")).owner).toMatchObject({ returnTo: "sheet", sheet: null })
      expect((await read(await teacher(), copy, `?return_to=sheet&sheet=${anchor}`)).owner).toBeNull()
    }),
  )

  it(
    "un devoir de « Ma classe », pas celui d'une autre classe",
    inRollback(async () => {
      const { client, copy, student, essential, exercise, classroom } = await setup()
      const other = await exerciseWith({ essential_id: essential.id }, 1)
      const assigned_at = new Date(Date.now() - 60 * MINUTE)
      const assign = (classroomId: number, exerciseId: number, batch_public_id: string) =>
        assignment(classroomId, exerciseId, { assignable_type: "Exercise", batch_public_id, assigned_at })
      const mine = await assign(classroom.id, exercise.id, "BATCHREDOXXXX")
      const theirs = await assign(classroom.id, other.id, "BATCHREDOXXXX")
      await update("exercise_sessions", copy.id, { classroom_assignment_id: mine.id })
      const sheet = async (anchor: string) => (await read(client, copy, `?return_to=class&sheet=${anchor}`)).owner?.sheet
      expect(await sheet("devoir-batchredoxxxx")).toMatchObject({ isFound: true, next: other.public_id })
      await done(student.id, other.id, 50, { classroom_assignment_id: theirs.id })
      expect(await sheet("devoir-batchredoxxxx")).toMatchObject({ isFound: true, next: null })

      await assign((await classroomOf(exercise.course_id)).id, exercise.id, "BATCHAUTRE")
      expect(await sheet("devoir-batchautre")).toMatchObject({ isFound: false, next: null })
      await assign(classroom.id, (await exerciseWith({ essential_id: essential.id }, 1)).id, "BATCHAUTRED")
      expect(await sheet("devoir-batchautred")).toMatchObject({ isFound: false, next: null })
    }),
  )

  it(
    "trois copies d'affilée : l'heure de reprise, sans « Refaire » ; espacées, il reste ; l'enseignant ne la lit pas",
    inRollback(async () => {
      const { client, complete, teacher } = await setup()
      const three = async (at: string, gaps: readonly number[]) => {
        clock(at)
        let last = await complete(50)
        for (const minutes of gaps) {
          later(minutes)
          last = await complete(50)
        }
        later(5)
        return read(client, last)
      }
      expect(await three("2026-10-28T10:00:00Z", [40, 10])).toMatchObject({ canRestart: true, owner: { resumeAt: null } })
      const paused = await three("2026-10-29T10:00:00Z", [10, 10])
      expect(paused).toMatchObject({ canRestart: false, owner: { resumeAt: "2026-10-29T10:50:00.000Z" } })
      expect(await read(await teacher(), { public_id: paused.sessionPublicId })).toMatchObject({ canRestart: false, owner: null })
    }),
  )
})

describe("l'enseignant et l'équipe", () => {
  it(
    "le nom de l'élève et le compte des réponses justes, avec la correction ; aucun score",
    inRollback(async () => {
      const { copy, teacher } = await setup()
      for (const reader of [await teacher(), await signInAs("team")]) {
        const { json, text } = await reader.get<SessionResultModel>(path(copy))
        expect(json).toMatchObject({ badgeLevel: "bronze", isRevealed: true, canRestart: false, owner: null })
        expect(json.reader).toEqual({
          studentName: "Mariam Traoré",
          correctCount: 1,
          questionCount: 2,
          points: null,
          received: null,
          packDeliveredAt: null,
        })
        expect(json.review.flatMap(({ answers }) => answers).filter(({ correct }) => correct)).toHaveLength(2)
        expect(text).not.toMatch(/score|percent/i)
      }
      expect(await events("correction_opened")).toEqual([])
    }),
  )

  it(
    "les points corrigés automatiquement, quand l'exercice n'est pas tout à 1 point",
    inRollback(async () => {
      const { client, copy, first, teacher } = await setup()
      await update("questions", first, { points: "1.5" } as never)
      expect((await read(await teacher(), copy)).reader?.points).toEqual({ earned: 1, graded: 2.5 })
      expect((await client.get(path(copy))).text).not.toContain("graded")
    }),
  )

  it(
    "une copie rendue hors ligne, et un devoir commencé après la remise du corrigé ; l'élève ne lit ni l'un ni l'autre",
    inRollback(async () => {
      const { client, copy, student, classroom, exercise, teacher } = await setup()
      const { id } = await assignment(classroom.id, exercise.id, { assignable_type: "Exercise" })
      const [delivered, completed, received] = ["2026-10-10T09:00:00.000Z", "2026-10-10T11:00:00.000Z", "2026-10-12T08:30:00.000Z"] as const
      await deliverPack(student.id, exercise.id, new Date(delivered))
      await update("exercise_sessions", copy.id, {
        classroom_assignment_id: id,
        started_at: new Date("2026-10-10T10:00:00Z"),
        completed_at: new Date(completed),
        received_at: new Date(received),
      })
      expect((await read(await teacher(), copy)).reader).toMatchObject({
        received: { completedAt: completed, receivedAt: received },
        packDeliveredAt: delivered,
      })
      expect((await client.get(path(copy))).text).not.toMatch(/receivedAt|packDeliveredAt/)
    }),
  )
})

describe("l'invitation aux notifications", () => {
  it(
    "à l'élève qui réussit, avec une clé publique ; pas à qui lit sa copie",
    inRollback(async () => {
      const { client, copy, teacher } = await setup()
      configure({ ...config(), push: { ...config().push, publicKey: "cle-publique" } })
      await update("exercise_sessions", copy.id, { score_percent: 20 })
      expect((await read(client, copy)).owner?.invitation).toBeNull()
      await update("exercise_sessions", copy.id, { score_percent: 60 })
      expect((await read(client, copy)).owner?.invitation).toEqual({ vapidKey: "cle-publique" })
      expect((await (await teacher()).get(path(copy))).text).not.toContain("cle-publique")
      configure({ ...config(), push: { ...config().push, publicKey: null } })
      expect((await read(client, copy)).owner?.invitation).toBeNull()
    }),
  )
})
