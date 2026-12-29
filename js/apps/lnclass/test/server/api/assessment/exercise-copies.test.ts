import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { CloseExerciseSession } from "@lnclass/domain/assessment/use-cases/close-exercise-session"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { t } from "#i18n/server.ts"
import routes from "#server/api/assessment/exercise-copies.routes.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { attempt, exerciseWith, kindQuestion, pairs, session, update } from "../../../assessment/queries/support.ts"
import { clientFor, events, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { attempts, opened, pick, pupilElsewhere, pupilOf, reload, resultOf, right, send, shown, wrong } from "./copies-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => setQueue({ enqueue: async () => true }))
afterEach(() => {
  setQueue(null)
  vi.restoreAllMocks()
})

const field = (name: string, code: string) =>
  t(`activemodel.errors.models.dtos/assessment/attempt_input.attributes.${name}.${code}`, { count: 200 })
const UNREADABLE = { status: 422, json: { errors: { base: [t("errors.codes.invalid")] } } }
const refused = (number: number, name: string, code: string) => ({ status: 422, json: { errors: { [number]: [field(name, code)] } } })
const alert = (message: string) => ({ kind: "alert", message })

/** Un exercice de deux questions à choix et sa copie ouverte. */
async function twoQuestions() {
  const given = await opened()
  const [first, second] = given.exercise.questions
  if (!first || !second) throw new Error("deux questions attendues")
  const on = await given.start()
  const untouched = async () => expect([(await attempts(on)).length, (await reload(on)).status]).toEqual([0, "started"])
  return { ...given, first, second, on, untouched }
}
/** Un exercice fait des questions données (type, réponses, attributs) et sa copie ouverte. */
async function sheetOf(...asked: [type: string, answers: Parameters<typeof kindQuestion>[2], more?: object][]) {
  const given = await opened({ title: "Devoir" }, 0)
  const questions = []
  for (const [type, answers, more] of asked) questions.push(await kindQuestion(given.exercise.id, type, answers, more))
  const on = await given.start()
  const untouched = async () => expect([(await attempts(on)).length, (await reload(on)).status]).toEqual([0, "started"])
  const copy = (answers: object) => send(given.client, on, answers)
  const [asked1, asked2 = asked1] = questions
  if (!asked1 || !asked2) throw new Error("une question attendue")
  return { ...given, questions, first: asked1, second: asked2, on, untouched, copy }
}

describe("rendre sa copie", () => {
  it(
    "complète : vers le résultat ; la session close, la note, les tentatives, l'événement et l'envoi des notifications",
    inRollback(async () => {
      const { client, student, first, second, on } = await twoQuestions()
      const reply = await send(client, on, { ...pick(on, 1, first, right(first)), ...pick(on, 2, second, [wrong(second)]) })

      expect(reply).toMatchObject(resultOf(on))
      expect(reply.json).toEqual({ redirect: `/sessions/${on.public_id}/result` })
      expect(await reload(on)).toMatchObject({ status: "completed", score_percent: 50, answered_count: 2 })
      expect(await attempts(on)).toMatchObject([
        { question_id: first.id, correct: true, unanswered: false },
        { question_id: second.id, correct: false, unanswered: false },
      ])
      expect((await events("exercise_completed")).map(({ user_id }) => user_id)).toEqual([student.id])
    }),
  )

  it(
    "une question vide compte fausse et « sans réponse » ; une réponse sur deux donne Bronze",
    inRollback(async () => {
      const { client, student, first, second, on } = await twoQuestions()
      await send(client, on, { ...pick(on, 1, first, [wrong(first)]), 2: { display_order: [] } })
      expect((await attempts(on))[1]).toMatchObject({ question_id: second.id, correct: false, unanswered: true, selected_answer_ids: [] })
      const badges = await db().selectFrom("exercise_badges").where("student_id", "=", student.id).selectAll().execute()
      expect(badges).toMatchObject([{ level: "bronze", exercise_session_id: on.id }])
    }),
  )

  it.each([
    ["sans corps", undefined],
    ["des réponses qui ne sont pas une table", { answers: "x" }],
    ["une liste", { answers: [] }],
    ["chaque question d'une forme inattendue", { answers: { 1: "x", 2: 3 } }],
  ])("%s : une copie vide, 0 %%, sans médaille", (_title, body) =>
    inRollback(async () => {
      const { client, on } = await twoQuestions()
      expect(await client.post(`/api/sessions/${on.public_id}/copy`, body)).toMatchObject(resultOf(on))
      expect((await reload(on)).score_percent).toBe(0)
      expect((await attempts(on)).map(({ unanswered }) => unanswered)).toEqual([true, true])
      expect(await db().selectFrom("exercise_badges").selectAll().execute()).toEqual([])
    })(),
  )

  it(
    "rendue deux fois : la seconde ne réécrit rien et mène au résultat",
    inRollback(async () => {
      const { client, first, on } = await twoQuestions()
      await send(client, on, pick(on, 1, first, right(first)))
      expect(await send(client, on, pick(on, 1, first, [wrong(first)]))).toMatchObject(resultOf(on))
      expect([(await attempts(on)).length, (await reload(on)).score_percent]).toEqual([2, 50])
    }),
  )

  it(
    "une tentative déjà en base (ancien mode) : la copie la garde, note le reste et clôt",
    inRollback(async () => {
      const { client, first, second, on } = await twoQuestions()
      await attempt(on, { questionId: first.id })
      const reply = await send(client, on, { ...pick(on, 1, first, [wrong(first)]), ...pick(on, 2, second, right(second)) })
      expect(reply).toMatchObject(resultOf(on))
      expect(await reload(on)).toMatchObject({ status: "completed", score_percent: 100 })
      expect((await attempts(on)).map(({ correct }) => correct)).toEqual([true, true])
    }),
  )

  it(
    "un exercice de notion échoué ouvre la lacune ; un exercice de toute la leçon n'en ouvre pas",
    inRollback(async () => {
      const { client, student, exercise, first, second, on } = await twoQuestions()
      const lesson = await exerciseWith({ essential_id: null, course_id: exercise.course_id })
      const other = await kindQuestion(lesson.id, "single_choice", ["vrai", { content: "faux", correct: false }])
      const whole = await session(student.id, lesson.id)
      const gaps = () => db().selectFrom("knowledge_gaps").select(["essential_id", "student_id"]).execute()
      expect(await send(client, whole, pick(whole, 1, other, [wrong(other)]))).toMatchObject(resultOf(whole))
      expect(await gaps()).toEqual([])
      await send(client, on, { ...pick(on, 1, first, [wrong(first)]), ...pick(on, 2, second, [wrong(second)]) })
      expect(await gaps()).toEqual([{ essential_id: exercise.essential_id, student_id: student.id }])
    }),
  )

  it(
    "une clôture refusée annule tout : ni tentative ni compteur",
    inRollback(async () => {
      const { client, on, untouched } = await twoQuestions()
      vi.spyOn(CloseExerciseSession.prototype, "call").mockResolvedValue(failure("forbidden"))
      expect((await send(client, on, {})).status).toBe(403)
      await untouched()
      expect((await reload(on)).answered_count).toBe(0)
    }),
  )
})

describe("copie refusée : 422, un message par question en cause, rien d'écrit", () => {
  it(
    "trop de propositions cochées : seule cette question a un message, sans doublon",
    inRollback(async () => {
      const { client, first, second, on, untouched } = await twoQuestions()
      const both = pick(on, 1, first, [wrong(first), ...right(first)])
      expect((await send(client, on, { ...both, ...pick(on, 2, second, [wrong(second)]) })).json).toEqual(
        refused(1, "answer_ids", "wrong_selection").json,
      )
      // À côté d'une réponse qui n'est pas une table.
      expect((await send(client, on, { 1: "x", ...pick(on, 2, second, [wrong(second), ...right(second)]) })).json).toEqual(
        refused(2, "answer_ids", "wrong_selection").json,
      )
      await untouched()
    }),
  )

  it(
    "entrées hostiles",
    inRollback(async () => {
      const { client, first, on, untouched } = await twoQuestions()
      const good = pick(on, 1, first, right(first))
      const hostile: object[] = [
        { 1: { display_order: ["7"] } },
        { 1: { display_order: ["0", "0"] } },
        { 1: { display_order: [String(first.answers[0]?.id)] } },
        { 1: { response_text: "a\0b" } },
        { ...good, 999999: { display_order: ["1"] } },
        // L'identifiant d'une question ne remplace pas son numéro.
        { [first.id]: { display_order: ["1"] } },
        Object.fromEntries(Array.from({ length: 101 }, (_, index) => [index + 1, { display_order: ["1"] }])),
        { "pas-un-numero": { display_order: ["1"] } },
      ]
      for (const answers of hostile) {
        expect((await send(client, on, answers)).status, JSON.stringify(answers).slice(0, 60)).toBe(422)
        await untouched()
      }
      expect(await send(client, on, hostile.at(-1))).toMatchObject(UNREADABLE)
    }),
  )

  it.each([
    ["un octet nul", "a\0b", "invalid"],
    ["201 caractères", "x".repeat(201), "too_long"],
  ])("texte à trous, %s", (_title, text, code) =>
    inRollback(async () => {
      const { copy, untouched } = await sheetOf(["fill_blank", ["Paris"], { content: "La capitale est ___." }])
      expect(await copy({ 1: { response_text: text } })).toMatchObject(refused(1, "response_text", code))
      await untouched()
    })(),
  )

  it.each([
    ["2 001 caractères", "é".repeat(2001), "text_too_long"],
    ["un octet nul", "a\0b", "invalid"],
  ])("réponse rédigée, %s", (_title, text, code) =>
    inRollback(async () => {
      const { copy, untouched } = await sheetOf(["written", []])
      expect(await copy({ 1: { response_text: text } })).toMatchObject(refused(1, "response_text", code))
      await untouched()
    })(),
  )
})

describe("où mène un refus", () => {
  it(
    "les droits : la copie d'un autre élève 403 ; inconnue 404 ; sans connexion 401 ; les autres rôles 403",
    inRollback(async () => {
      const { classroom, first, on, untouched } = await twoQuestions()
      const other = await clientFor(await pupilOf(classroom.id))
      const good = pick(on, 1, first, right(first))
      expect((await send(other, on, good)).status).toBe(403)
      expect((await send(other, { public_id: "inconnu000000" }, good)).status).toBe(404)
      await expectRights(
        `POST /api/sessions/${on.public_id}/copy`,
        { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 403 },
        { body: { answers: good } },
      )
      await untouched()
    }),
  )

  it(
    "double envoi, l'autre requête a gagné : au résultat, sans alerte (B-038)",
    inRollback(async () => {
      const { client, on } = await twoQuestions()
      vi.spyOn(ExerciseSessionRepository.prototype, "recordCopy").mockResolvedValue("duplicate")
      expect((await send(client, on, {})).json).toEqual({ redirect: `/sessions/${on.public_id}/result` })
    }),
  )

  it(
    "copie abandonnée : à l'exercice, avec l'alerte",
    inRollback(async () => {
      const { client, exercise, on } = await twoQuestions()
      await update("exercise_sessions", on.id, { status: "abandoned" })
      expect((await send(client, on, {})).json).toEqual({
        redirect: `/exercises/${exercise.public_id}`,
        flash: alert(t("assessment.exercise_sessions.show.abandoned")),
      })
      expect(await attempts(on)).toEqual([])
    }),
  )

  it(
    "exercice retiré pendant la copie : à la leçon, à la notion ou à toute la leçon",
    inRollback(async () => {
      const { client, student, exercise, on } = await twoQuestions()
      const lesson = await exerciseWith({ essential_id: null, course_id: exercise.course_id })
      const onLesson = await session(student.id, lesson.id)
      const course = await db().selectFrom("courses").where("id", "=", exercise.course_id).select("slug").executeTakeFirstOrThrow()
      const essential = await db().selectFrom("essentials").where("id", "=", exercise.essential_id).select("slug").executeTakeFirstOrThrow()
      const flash = alert(t("assessment.exercise_copies.create.archived"))
      for (const { id } of [exercise, lesson]) await update("exercises", id, { status: "archived" })

      expect((await send(client, on, {})).json).toEqual({ redirect: `/courses/${course.slug}#notion-${essential.slug}`, flash })
      expect((await send(client, onLesson, {})).json).toEqual({ redirect: `/courses/${course.slug}#toute-la-lecon`, flash })
      expect([...(await attempts(on)), ...(await attempts(onLesson))]).toEqual([])
    }),
  )

  it(
    "un élève hors niveau ne rend pas sa propre copie : 404, de notion comme de toute la leçon",
    inRollback(async () => {
      const { exercise } = await twoQuestions()
      const lesson = await exerciseWith({ essential_id: null, course_id: exercise.course_id })
      const elsewhere = await pupilElsewhere()
      const client = await clientFor(elsewhere)
      for (const { id } of [exercise, lesson]) {
        const own = await session(elsewhere.id, id)
        expect((await send(client, own, {})).status).toBe(404)
        expect(await attempts(own)).toEqual([])
      }
    }),
  )
})

describe("les types de question", () => {
  it(
    "texte à trous : casse et espaces ignorés, faute de frappe fausse, blanc vide « sans réponse »",
    inRollback(async () => {
      const { exercise, student, copy, on, client } = await sheetOf(["fill_blank", ["Abidjan", "Babi"], { content: "C'est ___ ." }])
      await copy({ 1: { response_text: "ABIDJAN  " } })
      expect(await attempts(on)).toMatchObject([{ correct: true, response_text: "ABIDJAN", selected_answer_ids: [] }])
      for (const [text, expected] of [
        ["Abidjn", { correct: false, unanswered: false, response_text: "Abidjn" }],
        [" ", { correct: false, unanswered: true, response_text: null }],
      ] as const) {
        const again = await session(student.id, exercise.id)
        expect(await send(client, again, { 1: { response_text: text } })).toMatchObject(resultOf(again))
        expect(await attempts(again)).toMatchObject([expected])
      }
    }),
  )

  it(
    "nombre : une saisie illisible est refusée, la marge s'applique, le moins Unicode est lu",
    inRollback(async () => {
      const { copy, on, untouched } = await sheetOf(["numeric", ["42,75"], { numeric_tolerance: "0.25" }], ["numeric", ["-2"]])
      expect((await copy({ 1: { response_text: "42,,75" } })).json).toEqual(refused(1, "response_text", "not_a_number").json)
      await untouched()
      await copy({ 1: { response_text: "42.6" }, 2: { response_text: "−2" } })
      expect(await attempts(on)).toMatchObject([
        { correct: true, response_text: "42.6" },
        { correct: true, response_text: "−2" },
      ])
    }),
  )

  it(
    "ordre : le bon est juste et gardé par ids, une étape mal placée est fausse, un doublon est refusé",
    inRollback(async () => {
      const steps = ["Prophase", "Métaphase", "Anaphase", "Télophase"]
      const { copy, on, first, second, untouched } = await sheetOf(["ordering", steps], ["ordering", steps])
      expect(await copy({ 1: { display_order: ["0", "0", "1", "2"] } })).toMatchObject(refused(1, "display_order", "wrong_order"))
      await untouched()
      const [a = 0, b = 0, ...others] = second.ids
      await copy({
        1: { display_order: shown(on, first, first.ids, { solution: true }) },
        2: { display_order: shown(on, second, [b, a, ...others], { solution: true }) },
      })
      expect(await attempts(on)).toMatchObject([
        { correct: true, selected_answer_ids: first.ids },
        { correct: false, selected_answer_ids: [b, a, ...others] },
      ])
    }),
  )

  it(
    "relier : trois paires justes, un élément non relié refusé, une paire fausse",
    inRollback(async () => {
      const sides = pairs(["3(x+1)", "3x+3"], ["2(x-4)", "2x-8"], ["5(2+x)", "10+5x"])
      const { copy, on, first, second, untouched } = await sheetOf(["matching", sides], ["matching", sides])
      expect(await copy({ 1: { display_order: ["", "0", "1"] } })).toMatchObject(refused(1, "display_order", "incomplete_pairs"))
      await untouched()
      const [a = 0, b = 0, c = 0] = second.ids
      await copy({
        1: { display_order: shown(on, first, first.ids, { solution: true }) },
        2: { display_order: shown(on, second, [b, a, c], { solution: true }) },
      })
      expect(await attempts(on)).toMatchObject([
        { correct: true, selected_answer_ids: first.ids },
        { correct: false, selected_answer_ids: [b, a, c] },
      ])
    }),
  )

  it(
    "un devoir : la liste se note, la réponse rédigée se garde sans compter, le cahier n'est jamais lu",
    inRollback(async () => {
      const list = [{ content: "parallèles", correct: false }, "alignés"]
      const { copy, on, first } = await sheetOf(
        ["select", list, { content: "Ils sont ___." }],
        ["written", [], { points: 2 }],
        ["notebook", []],
      )
      const long = `${"x".repeat(995)}${"\r\n".repeat(10)}${"x".repeat(995)}` // 2 000 caractères une fois les fins de ligne ramenées à une
      const reply = await copy({
        1: { display_order: shown(on, first, [first.ids[1] ?? 0]) },
        2: { response_text: long },
        3: { response_text: "ignoré" },
      })
      expect(reply).toMatchObject(resultOf(on))
      const [one, two, three] = await attempts(on)
      expect([one?.correct, two?.correct, three?.correct]).toEqual([true, false, false])
      expect([two?.response_text?.length, three?.response_text]).toEqual([2000, null])
      expect((await reload(on)).score_percent).toBe(100)
    }),
  )

  it(
    "cinq types mélangés, quatre justes : 80 %, médaille Or",
    inRollback(async () => {
      const { exercise, client, start } = await opened({ title: "Mélange" }, 1)
      const [choice] = exercise.questions
      if (!choice) throw new Error("une question attendue")
      await kindQuestion(exercise.id, "fill_blank", ["Abidjan"], { content: "Capitale : ___ ." })
      await kindQuestion(exercise.id, "numeric", ["-2"])
      const steps = await kindQuestion(exercise.id, "ordering", ["A", "B", "C"])
      const linked = await kindQuestion(exercise.id, "matching", pairs(["a", "1"], ["b", "2"], ["c", "3"]))
      const on = await start()
      const [a = 0, b = 0, c = 0] = linked.ids
      await send(client, on, {
        ...pick(on, 1, choice, right(choice)),
        2: { response_text: "abidjan" },
        3: { response_text: "−2" },
        4: { display_order: shown(on, steps, steps.ids, { solution: true }) },
        5: { display_order: shown(on, linked, [b, a, c], { solution: true }) },
      })
      expect((await attempts(on)).map(({ correct }) => correct)).toEqual([true, true, true, true, false])
      expect(await reload(on)).toMatchObject({ status: "completed", score_percent: 80, correct_count: 4 })
      expect(await db().selectFrom("exercise_badges").select("level").execute()).toEqual([{ level: "gold" }])
    }),
  )
})

describe("une question à plusieurs cases (ADR-0120)", () => {
  const TWO = [
    { content: "3", blank: 0 },
    { content: "4", blank: 1 },
  ]
  const thales = () =>
    sheetOf(["numeric", TWO, { points: 2, content: "AN = ___  MN = ___" }], ["fill_blank", ["Abidjan"], { content: "Capitale ___" }])
  const LIST = [
    { content: "mange", blank: 0 },
    { content: "dort", correct: false, blank: 0 },
    { content: "sort", blank: 1 },
    { content: "boit", correct: false, blank: 1 },
  ]
  const list = async () => {
    const given = await sheetOf(["select", LIST, { points: 2, content: "Il ___ puis il ___." }])
    const indexOf = (text: string) =>
      shown(
        given.on,
        given.first,
        given.first.answers.filter(({ content }) => content === text).map(({ id }) => id),
      )[0]
    return { ...given, indexOf }
  }

  it(
    "2 points, une case juste : 1 point sur 3 avec l'autre question, un verdict par case",
    inRollback(async () => {
      const { copy, on } = await thales()
      expect(await copy({ 1: { blanks: { 0: "3", 1: "5" } }, 2: { response_text: "Abidjan" } })).toMatchObject(resultOf(on))
      expect(await attempts(on)).toMatchObject([
        { correct: false, blank_responses: ["3", "5"], blank_results: [true, false] },
        { correct: true, blank_responses: [], blank_results: [] },
      ])
      expect(await reload(on)).toMatchObject({ status: "completed", score_percent: 66 })
    }),
  )

  it(
    "seule, une case juste sur deux : 50 %",
    inRollback(async () => {
      const { copy, on } = await sheetOf(["numeric", TWO, { points: 2, content: "___ et ___" }])
      await copy({ 1: { blanks: { 0: "3", 1: "9" } } })
      expect(await reload(on)).toMatchObject({ status: "completed", score_percent: 50 })
    }),
  )

  it(
    "une case illisible refuse la copie entière ; toutes vides, la question est sans réponse",
    inRollback(async () => {
      const { copy, on, untouched } = await thales()
      expect(await copy({ 1: { blanks: { 0: "3", 1: "x,,y" } } })).toMatchObject(refused(1, "response_text", "not_a_number"))
      await untouched()
      await copy({ 1: { blanks: { 0: "", 1: " " } }, 2: { response_text: "Abidjan" } })
      expect((await attempts(on))[0]).toMatchObject({ unanswered: true, blank_responses: [], blank_results: [] })
      expect((await reload(on)).score_percent).toBe(33)
    }),
  )

  it(
    "une liste par case : la valeur est l'indice d'affichage",
    inRollback(async () => {
      const { copy, on, indexOf } = await list()
      expect(await copy({ 1: { blanks: { 0: indexOf("mange"), 1: indexOf("boit") } } })).toMatchObject(resultOf(on))
      expect(await attempts(on)).toMatchObject([{ correct: false, blank_responses: ["mange", "boit"], blank_results: [true, false] }])
      expect((await reload(on)).score_percent).toBe(50)
    }),
  )

  it(
    "la proposition d'une autre case, ou une case en trop : 422",
    inRollback(async () => {
      const { copy, untouched, indexOf } = await list()
      for (const blanks of [
        { 0: indexOf("sort"), 1: "" },
        { 0: "0", 1: "1", 2: "2" },
      ])
        expect((await copy({ 1: { blanks } })).status).toBe(422)
      await untouched()
    }),
  )
})

it(
  "ouvrir un indice ne change pas la note",
  inRollback(async () => {
    const { exercise, client, student, first, second, on } = await twoQuestions()
    await update("questions", second.id, { hint: "Pense au rapport." })
    const notes = []
    for (const [copy, hinted] of [
      [on, []],
      [null, [second.id]],
    ] as const) {
      const sheet = copy ?? (await session(student.id, exercise.id))
      await update("exercise_sessions", sheet.id, { hinted_question_ids: [...hinted] })
      await send(client, sheet, { ...pick(sheet, 1, first, right(first)), ...pick(sheet, 2, second, right(second)) })
      const { status, score_percent, hinted_question_ids } = await reload(sheet)
      notes.push([status, score_percent, hinted_question_ids])
    }
    expect(notes).toEqual([
      ["completed", 100, []],
      ["completed", 100, [second.id]],
    ])
  }),
)

it(
  "l'ancienne adresse d'une réponse question par question n'existe plus",
  inRollback(async () => {
    const { client, first, on, untouched } = await twoQuestions()
    expect((await client.post(`/api/sessions/${on.public_id}/attempts`, { question_id: first.id })).status).toBe(404)
    await untouched()
  }),
)
