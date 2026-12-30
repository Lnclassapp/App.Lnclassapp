import { beforeEach, describe, expect, test } from "vitest"
import type { Exercise } from "../../../src/assessment/entities/exercise.ts"
import type { Question } from "../../../src/assessment/entities/question.ts"
import {
  type AnswerText,
  CorrectExerciseText,
  type ExerciseText,
  type QuestionText,
} from "../../../src/assessment/use-cases/correct-exercise-text.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, exercise, FakeAudit, FakeExercises, FakeTransaction, only, question, refusal } from "../fakes.ts"

// edition-lecon-equipe, Lot B (ADR-0113 §4.6) : l'équipe corrige à l'écran le texte d'un exercice et la bonne réponse de ses
// questions, même déjà tentées ; questions et propositions ne s'ajoutent ni ne se retirent.
const NOW = new Date("2026-11-14T12:00:00Z")
const team = actor("team")
const stored = (questions: Question[]): Exercise => exercise(questions, { id: 5, publicId: "ex5", title: "Exercice", statement: "Sujet." })

let exercises: FakeExercises
let auditLog: FakeAudit

beforeEach(() => {
  const choice = question(
    1,
    "single_choice",
    [
      [11, "Deux", true],
      [12, "Trois", false],
    ],
    { content: "Combien ?", explanation: "Parce que." },
  )
  const numeric = question(2, "numeric", [[21, "4", true]], { content: "Calcule.", numericTolerance: 0 })
  exercises = new FakeExercises(stored([choice, numeric]))
  auditLog = new FakeAudit()
})

const answer = (id: number, content: string, correct: boolean, matchContent: string | null = null): AnswerText => {
  return { id, content, correct, matchContent }
}
const save = (text: ExerciseText, someone = team, publicId = "ex5") =>
  new CorrectExerciseText({
    exercises,
    auditLog,
    transaction: new FakeTransaction(),
    policy: new ManageContentPolicy(),
    clock: fixedClock(NOW),
  }).call({ actor: someone, publicId, text })

const text = (choice: Partial<QuestionText> = {}, fields: Partial<ExerciseText> = {}): ExerciseText => ({
  title: "Exercice corrigé",
  statement: "Sujet corrigé.",
  hint: "Relis.",
  questions: [
    {
      id: 1,
      content: "Combien vraiment ?",
      explanation: "Corrigé.",
      hint: "Compte.",
      answers: [answer(11, "Deux", false), answer(12, "Trois", true)],
      ...choice,
    },
    { id: 2, content: "Calcule bien.", explanation: null, hint: null, answers: [answer(21, "5", false)] },
  ],
  ...fields,
})
const errorsOf = async (given: ExerciseText) => {
  const result = await save(given)
  return result.ok ? {} : result.errors
}

test("l'équipe corrige les textes et la bonne proposition ; un nombre reste juste ; le journal nomme les questions changées", async () => {
  expect((await save(text())).ok).toBe(true)
  const written = only(exercises.corrected)
  expect([written.title, written.statement, written.hint]).toEqual(["Exercice corrigé", "Sujet corrigé.", "Relis."])
  expect(
    written.questions.map(({ content, explanation, hint, answers }) => [
      content,
      explanation,
      hint,
      answers.map((row) => [row.id, row.content, row.correct]),
    ]),
  ).toEqual([
    [
      "Combien vraiment ?",
      "Corrigé.",
      "Compte.",
      [
        [11, "Deux", false],
        [12, "Trois", true],
      ],
    ],
    ["Calcule bien.", null, null, [[21, "5", true]]],
  ])
  expect(exercises.locked).toEqual([5])
  expect(auditLog.entries).toEqual([
    {
      action: "content.corrected",
      actorId: 7,
      at: NOW,
      subjectType: "Exercise",
      subjectId: 5,
      metadata: { public_id: "ex5", answer_key_changed: [1] },
    },
  ])
})

test("hors équipe, refus ; un exercice inconnu est introuvable", async () => {
  expect(codeOf(await save(text(), actor("student")))).toBe("forbidden")
  expect(codeOf(await save(text(), team, "inconnu"))).toBe("not_found")
  expect(exercises.corrected).toEqual([])
})

test.each([
  ["retirée", [answer(11, "Deux", true)]],
  ["prise ailleurs", [answer(11, "Deux", true), answer(99, "Ailleurs", false)]],
])("une proposition %s est refusée : la structure reste celle de l'import", async (_, answers) => {
  expect(refusal(await save(text({ answers })))).toEqual(["invalid", { base: ["structure_changed"] }])
  expect(exercises.corrected).toEqual([])
})

test("deux bonnes réponses sur un choix unique : refus avec le numéro de la question", async () => {
  const result = await save(text({ answers: [answer(11, "Deux", true), answer(12, "Trois", true)] }))
  expect(refusal(result)).toEqual(["invalid", { "questions.1": ["wrong_correct_count"] }])
  expect(exercises.corrected).toEqual([])
})

test("un titre, un sujet ou une proposition vide est refusé avec son champ", async () => {
  expect(await errorsOf(text({}, { title: " " }))).toEqual({ title: ["blank"] })
  expect(await errorsOf(text({}, { statement: "" }))).toEqual({ statement: ["blank"] })
  const answers = [answer(11, " ", true), answer(12, "Trois", false)]
  expect(await errorsOf(text({ answers }))).toEqual({ "questions.1": ["answer_blank"] })
  expect(exercises.corrected).toEqual([])
})

test("une question déjà cassée à l'import : une coquille passe, retirer sa dernière bonne réponse est refusé", async () => {
  const rows = [
    [31, "A", true],
    [32, "B", false],
    [33, "C", false],
  ] as const
  exercises = new FakeExercises(stored([question(3, "multiple_correct_2", rows, { content: "Lesquelles ?" })]))
  const given = (first: boolean, content: string): ExerciseText => {
    const answers = [answer(31, "A", first), answer(32, "B", false), answer(33, "C", false)]
    return { title: "Exercice", statement: "Sujet.", hint: null, questions: [{ id: 3, content, explanation: null, hint: null, answers }] }
  }
  expect((await save(given(true, "Lesquelles vraiment ?"))).ok).toBe(true)
  const refused = await save(given(false, "Lesquelles ?"))
  expect(codeOf(refused)).toBe("invalid")
  expect(refused.ok ? [] : refused.errors["questions.1"]).toContain("wrong_correct_count")
})

describe("question, corrigé, indice ou proposition vide ou trop long : refus avec le numéro de la question", () => {
  test.each<[string, Partial<QuestionText>, string]>([
    ["question vide", { content: " " }, "content_blank"],
    ["question de 2 001 caractères", { content: "x".repeat(2001) }, "too_long"],
    ["corrigé de 2 001 caractères", { explanation: "x".repeat(2001) }, "too_long"],
    ["indice de 501 caractères", { hint: "x".repeat(501) }, "too_long"],
    ["proposition de 501 caractères", { answers: [answer(11, "x".repeat(501), true), answer(12, "Trois", false)] }, "too_long"],
  ])("%s", async (_, choice, code) => {
    expect(await errorsOf(text(choice))).toEqual({ "questions.1": [code] })
    expect(exercises.corrected).toEqual([])
  })
})

test("relier : la colonne de droite est corrigée, sans espaces de bord ; vide, elle est refusée", async () => {
  const rows = [
    [31, "Paris", true, 0, "France"],
    [32, "Rome", true, 0, "Italie"],
    [33, "Madrid", true, 0, "Espagne"],
  ] as const
  exercises = new FakeExercises(stored([question(3, "matching", rows, { content: "Associe." })]))
  const given = (right: string): ExerciseText => {
    const answers = rows.map(([id, left, , , match]) => answer(id, left, true, id === 31 ? right : match))
    const matching = { id: 3, content: "Associe.", explanation: null, hint: null, answers }
    return { title: "Exercice", statement: "Sujet.", hint: null, questions: [matching] }
  }
  expect((await save(given(" République française "))).ok).toBe(true)
  const written = only(only(exercises.corrected).questions)
  expect(written.answers.map(({ matchContent }) => matchContent)).toEqual(["République française", "Italie", "Espagne"])
  expect(codeOf(await save(given(" ")))).toBe("invalid")
})
