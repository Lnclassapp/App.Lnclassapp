import { describe, expect, test } from "vitest"
import { CopyInput } from "../../../src/assessment/dtos/copy-input.ts"
import { AnswerShuffle } from "../../../src/assessment/entities/answer-shuffle.ts"
import { SubmitAttemptPolicy } from "../../../src/assessment/policies/submit-attempt-policy.ts"
import type { ClosedSession } from "../../../src/assessment/use-cases/close-exercise-session.ts"
import { Rollback } from "../../../src/assessment/use-cases/rollback.ts"
import { SubmitExerciseCopy } from "../../../src/assessment/use-cases/submit-exercise-copy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../../src/shared/result.ts"
import {
  actor,
  codeOf,
  exercise,
  FakeExercises,
  FakeSessions,
  FakeTransaction,
  okValue,
  only,
  question,
  refusal,
  SESSION,
  SESSION_ID,
  session,
  student,
} from "../fakes.ts"

// CA-15 à CA-19 (ADR-0112) : la copie est lue, corrigée et notée en un envoi ; une question vide compte faux ; un second envoi
// n'écrit rien ; une réponse illisible refuse la copie entière.
const NOW = new Date("2026-10-28T12:00:00Z")

const choice = (id: number, right: number, wrong: number) => {
  const rows = [right, wrong].sort((a, b) => a - b).map((answerId) => [answerId, "P", answerId === right] as const)
  return question(id, "true_false", rows)
}
const standard = exercise([choice(1, 11, 12), question(2, "numeric", [[20, "42", true]]), choice(3, 32, 31)])

type Options = {
  someone?: typeof student | null
  stored?: ReturnType<typeof session>
  on?: typeof standard | null
  policy?: Pick<SubmitAttemptPolicy, "call">
  closing?: Failure
}

function setup({ someone = student, stored = session(), on = standard, policy = new SubmitAttemptPolicy(), closing }: Options = {}) {
  const sessions = new FakeSessions(stored)
  const transaction = new FakeTransaction()
  const closes: unknown[] = []
  const close = {
    call: async (input: { actor: unknown; session: { id: number }; essentialId: number | null }): Promise<Result<ClosedSession>> => {
      closes.push([input.actor, input.session.id, input.essentialId])
      return closing ?? success({ scorePercent: 50, badgeLevel: "bronze", earnedNow: true })
    },
  }
  const exercises = new FakeExercises(...(on ? [on] : []))
  const useCase = new SubmitExerciseCopy({ sessions, exercises, policy, close, transaction, clock: fixedClock(NOW) })
  const submit = (answers: unknown = {}, sessionPublicId = SESSION) =>
    useCase.call({ actor: someone, dto: new CopyInput({ sessionPublicId, answers }) })
  const isUntouched = () => sessions.given.length === 0 && closes.length === 0
  return { sessions, transaction, closes, submit, isUntouched }
}

/** Les indices d'affichage de la session pour les propositions données (ADR-0091 §4.4) : jamais leurs identifiants. */
function shown(questionId: number, ids: readonly number[], on = standard) {
  const answerIds = on.questions.find(({ id }) => id === questionId)?.answerIds ?? []
  const shuffled = AnswerShuffle.for({ sessionId: SESSION_ID, questionId, ids: answerIds })
  return { display_order: ids.map((id) => String(shuffled.indexOf(id))) }
}

/** La copie acceptée : ses tentatives, par question. */
async function attemptsOf(answers: unknown, on = standard) {
  const { sessions, submit } = setup({ on })
  okValue(await submit(answers))
  return new Map(sessions.given.map((row) => [row.questionId, row]))
}

/** Le refus d'une copie, dont on vérifie qu'elle n'a rien écrit ni rien clos. */
async function refused(answers: unknown, options: Options = {}) {
  const { submit, isUntouched } = setup(options)
  const result = await submit(answers)
  expect(isUntouched()).toBe(true)
  return refusal(result)
}

describe("la copie", () => {
  test("CA-15 : juste, elle est enregistrée en un envoi sous verrou, puis la session est close dans la même transaction", async () => {
    const { sessions, transaction, closes, submit } = setup()
    const submitted = okValue(await submit({ "1": shown(1, [11]), "2": { response_text: " 42 " }, "3": shown(3, [31]) }))
    expect(submitted).toMatchObject({ sessionPublicId: SESSION, alreadyClosed: false, closed: { scorePercent: 50 } })
    expect(
      sessions.given.map((row) => [row.questionId, row.selectedAnswerIds, row.responseText, row.correct, row.unanswered, row.answeredAt]),
    ).toEqual([
      [1, [11], null, true, false, NOW],
      [2, [], "42", true, false, NOW],
      [3, [31], null, false, false, NOW],
    ])
    expect(closes).toEqual([[student, SESSION_ID, 9]])
    expect(sessions.calls).toEqual([["findByPublicId", true]])
    expect(transaction.calls).toBe(1)
  })

  test("CA-16 : une question absente, ou vide, compte fausse et sans réponse", async () => {
    const attempts = await attemptsOf({ "1": shown(1, [11]), "2": { response_text: "   " } })
    expect([...attempts.values()].map((row) => [row.questionId, row.correct, row.unanswered])).toEqual([
      [1, true, false],
      [2, false, true],
      [3, false, true],
    ])
    expect(attempts.get(2)).toMatchObject({ selectedAnswerIds: [], responseText: null })
  })

  test("CA-16 : entièrement vide, elle est acceptée", async () => {
    expect([...(await attemptsOf({})).values()].map(({ unanswered }) => unanswered)).toEqual([true, true, true])
  })

  test("CA-17 : un second envoi de la copie rendue réussit sans rien écrire ni rien clore", async () => {
    const { submit, isUntouched } = setup({ stored: session({ status: "completed" }) })
    expect(okValue(await submit({ "1": shown(1, [11]) }))).toEqual({ sessionPublicId: SESSION, alreadyClosed: true, closed: null })
    expect(isUntouched()).toBe(true)
  })

  test("CA-17 : deux envois qui se suivent n'écrivent qu'une copie (doublon refusé par le repository)", async () => {
    const { sessions, closes, submit } = setup()
    await submit({ "1": shown(1, [11]) })
    expect(refusal(await submit())).toEqual(["conflict", { base: ["already_answered"] }])
    expect([sessions.given.length, closes.length]).toEqual([3, 1])
  })

  test("CA-18 : une réponse mal formée refuse toute la copie, erreurs rangées par numéro de question", async () => {
    expect(await refused({ "1": shown(1, [11]), "2": { response_text: "abc" }, "3": shown(3, [31, 32]) })).toEqual([
      "invalid",
      { "2.response_text": ["not_a_number"], "3.answer_ids": ["wrong_selection"] },
    ])
  })

  test("CA-21 : un exercice de toute la leçon clôt sans notion", async () => {
    const { closes, submit } = setup({ on: exercise(standard.questions, { essentialId: null }) })
    await submit()
    expect(closes).toEqual([[student, SESSION_ID, null]])
  })
})

describe("menace : une copie hostile ne s'écrit pas", () => {
  test.each<[string, unknown, unknown]>([
    ["un nombre de plus de 200 caractères", { "2": { response_text: "1".repeat(201) } }, { "2.response_text": ["too_long"] }],
    ["un octet nul", { "2": { response_text: "4\u00002" } }, { "2.response_text": ["invalid"] }],
    ["une question étrangère à l'exercice", { "1": shown(1, [11]), "999": shown(1, [11]) }, { base: ["invalid_copy"] }],
    ["plus de réponses que de questions", Object.fromEntries([1, 2, 3, 4].map((id) => [id, shown(1, [11])])), { base: ["invalid_copy"] }],
    ["une clé qui n'est pas un nombre", { "1; DROP": shown(1, [11]) }, { base: ["invalid_copy"] }],
  ])("%s", async (_, answers, errors) => {
    expect(await refused(answers)).toEqual(["invalid", errors])
  })

  const refusing = { call: () => failure("forbidden") }
  test.each<[string, Options, unknown]>([
    ["la copie d'un autre élève", { stored: session({ studentId: 8 }) }, ["forbidden", {}]],
    ["la copie d'un autre élève, déjà rendue", { stored: session({ studentId: 8, status: "completed" }) }, ["forbidden", {}]],
    ["un autre rôle", { someone: actor("teacher") }, ["forbidden", {}]],
    ["sans acteur", { someone: null }, ["forbidden", {}]],
    ["un autre refus de la policy, rendu tel quel", { policy: refusing }, ["forbidden", {}]],
    ["un exercice disparu", { on: null }, ["not_found", {}]],
    ["une session abandonnée", { stored: session({ status: "abandoned" }) }, ["conflict", { base: ["session_closed"] }]],
    ["un exercice archivé", { on: exercise(standard.questions, { status: "archived" }) }, ["conflict", { base: ["exercise_archived"] }]],
  ])("%s", async (_, options, expected) => {
    expect(await refused({}, options)).toEqual(expected)
  })

  test("une session inconnue", async () => {
    expect(codeOf(await setup().submit({}, "inconnue"))).toBe("not_found")
  })

  // La clôture refusée annule la transaction : aucune tentative ne reste sans session close.
  test("une clôture qui échoue lève dans la transaction pour l'annuler, et rend son échec", async () => {
    const { transaction, submit } = setup({ closing: failure("forbidden") })
    expect(refusal(await submit())).toEqual(["forbidden", {}])
    expect(only(transaction.rolledBack)).toBeInstanceOf(Rollback)
  })
})

// ADR-0115 : la liste, la réponse rédigée et le cahier (menace W2 à W4, W7).
describe("un devoir", () => {
  const select = question(1, "select", [
    [11, "parallèles", false],
    [12, "alignés", true],
    [13, "proportionnelles", false],
  ])
  const written = question(2, "written", [], { explanation: "Corrigé", starter: "Non, car…", points: 2 })
  const homework = exercise([select, written, question(3, "notebook", [], { explanation: "Corrigé" })], { exerciseType: "evaluation" })

  test("un choix dans une liste poste l'indice d'affichage de la proposition ; il est corrigé comme un choix", async () => {
    const attemptWith = async (posted: unknown) => (await attemptsOf({ "1": posted }, homework)).get(1)
    expect(await attemptWith(shown(1, [12], homework))).toMatchObject({ selectedAnswerIds: [12], correct: true, unanswered: false })
    expect(await attemptWith(shown(1, [11], homework))).toMatchObject({ selectedAnswerIds: [11], correct: false, unanswered: false })
    expect(await attemptWith({ display_order: [""] })).toMatchObject({ unanswered: true })
  })

  test("CA-21 : une réponse rédigée de 2 000 caractères est gardée telle quelle, jamais corrigée", async () => {
    const text = `Non, car <b>AM/AB</b> ≠ AN/AC. ${"é".repeat(1969)}`
    expect(text).toHaveLength(2000)
    const attempt = (await attemptsOf({ "2": { response_text: text } }, homework)).get(2)
    expect(attempt).toMatchObject({ selectedAnswerIds: [], responseText: text, correct: false, unanswered: false })
  })

  test.each<[string, unknown, unknown]>([
    ["un identifiant de proposition (et non un indice)", { "1": { display_order: ["99"] } }, { "1.answer_ids": ["wrong_selection"] }],
    ["CA-22, W2 : 2 001 caractères", { "2": { response_text: "a".repeat(2001) } }, { "2.response_text": ["text_too_long"] }],
    ["W3 : un octet nul", { "2": { response_text: "a\0b" } }, { "2.response_text": ["invalid"] }],
    ["W4 : un texte mal encodé", { "2": { response_text: "a\uD800b" } }, { "2.response_text": ["invalid"] }],
  ])("%s refuse la copie", async (_, answers, errors) => {
    expect(await refused(answers, { on: homework })).toEqual(["invalid", errors])
  })

  test("un texte à trous de plus de 200 caractères est refusé ; 200 est accepté", async () => {
    const gaps = exercise([question(2, "fill_blank", [[20, "aligné", true]], { content: "Le point est ___." })])
    const long = (count: number) => ({ "2": { response_text: "a".repeat(count) } })
    expect(await refused(long(201), { on: gaps })).toEqual(["invalid", { "1.response_text": ["too_long"] }])
    expect((await attemptsOf(long(200), gaps)).get(2)?.responseText).toHaveLength(200)
  })

  test("W7 : le début de phrase n'est jamais une réponse ; une zone vide est sans réponse", async () => {
    for (const answers of [{}, { "2": { response_text: "   " } }])
      expect((await attemptsOf(answers, homework)).get(2)).toMatchObject({
        responseText: null,
        selectedAnswerIds: [],
        unanswered: true,
        correct: false,
      })
  })

  test("le cahier n'a pas de réponse : ce qui est posté est ignoré, aucun verdict", async () => {
    const posted = { response_text: "x".repeat(5000), answer_ids: ["12"], display_order: ["0"] }
    expect((await attemptsOf({ "3": posted }, homework)).get(3)).toMatchObject({
      selectedAnswerIds: [],
      responseText: null,
      correct: false,
    })
  })
})

describe("une liste à plusieurs cases", () => {
  const rows = [
    [21, "a", true, 0],
    [22, "b", false, 0],
    [23, "c", true, 1],
    [24, "d", false, 1],
  ] as const
  const lists = exercise([question(2, "select", rows, { content: "___ et ___" })])
  const [right] = shown(2, [21], lists).display_order

  test.each(["99", "-1", "abc"])("l'indice « %s », illisible ou hors bornes, refuse la copie", async (bad) => {
    expect(await refused({ "2": { blanks: { "0": right, "1": bad } } }, { on: lists })).toEqual([
      "invalid",
      { "1.answer_ids": ["wrong_selection"] },
    ])
  })

  test("une case vide reste vide", async () => {
    const attempts = await attemptsOf({ "2": { blanks: { "0": right, "1": "" } } }, lists)
    expect(attempts.get(2)).toMatchObject({ blankResults: [true, false], selectedAnswerIds: [21] })
  })
})
