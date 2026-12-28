import { expect, test } from "vitest"
import { Answer } from "../../../src/assessment/entities/answer.ts"
import { Question } from "../../../src/assessment/entities/question.ts"
import { Choice } from "../../../src/assessment/entities/question-kinds/choice.ts"
import { FillBlank } from "../../../src/assessment/entities/question-kinds/fill-blank.ts"
import { Matching } from "../../../src/assessment/entities/question-kinds/matching.ts"
import { Notebook } from "../../../src/assessment/entities/question-kinds/notebook.ts"
import { Numeric } from "../../../src/assessment/entities/question-kinds/numeric.ts"
import { Ordering } from "../../../src/assessment/entities/question-kinds/ordering.ts"
import { Select } from "../../../src/assessment/entities/question-kinds/select.ts"
import { Written } from "../../../src/assessment/entities/question-kinds/written.ts"
import { ContentImage } from "../../../src/shared/content-image.ts"
import { flagged, questionOf } from "./helpers.ts"

const question = (type: string, ...flags: boolean[]): Question => questionOf(type, flagged(...flags))

test("une réponse bien formée a le bon nombre de propositions distinctes de la question", () => {
  const multiple = question("multiple_correct_2", true, true, false)

  expect([[1, 3], [1], [1, 1], [1, 4]].map((ids) => multiple.isWellFormed(ids))).toEqual([true, false, false, false])
  expect(question("single_choice", false, true).isWellFormed([2])).toBe(true)
})

test("correcte si l'ensemble choisi est exactement l'ensemble correct", () => {
  const multiple = question("multiple_correct_3", true, false, true, true)

  expect(multiple.isCorrect([4, 1, 3])).toBe(true)
  expect(multiple.isCorrect([1, 2, 3])).toBe(false)
})

test.each<[string, boolean[], string[]]>([
  ["true_false", [true, false], []],
  ["single_choice", [true, false], []],
  ["multiple_correct_2", [true, false, true], []],
  ["multiple_correct_3", [true, true, false, true], []],
  ["true_false", [true, false, false], ["true_false_needs_two_answers"]],
  ["true_false", [true], ["true_false_needs_two_answers"]],
  ["single_choice", [true], ["too_few_answers"]],
  ["multiple_correct_2", [true, true], ["too_few_answers"]],
  ["multiple_correct_3", [true, true, true], ["too_few_answers"]],
  ["single_choice", [true, true, false], ["wrong_correct_count"]],
  ["multiple_correct_2", [true], ["too_few_answers", "wrong_correct_count"]],
])("structure selon l'ADR-0039 et le PRD (AS-03) : %s %j", (type, flags, errors) => {
  expect(question(type, ...flags).structureErrors).toEqual(errors)
})

test("structure : un type inconnu", () => {
  for (const questionType of ["open", null, "constructor"])
    expect(Question.structureErrorsFor({ questionType, answers: [], points: 99 })).toEqual(["unknown_question_type"])
})

test("une réponse d'une autre case est refusée par les types à une seule case", () => {
  const strayed = flagged(true, false).map((answer, index) => answer.with({ blank: index }))
  expect(questionOf("single_choice", strayed).structureErrors).toEqual(["blank_not_allowed"])
})

test("une copie sans correction ne dit rien des propositions correctes", () => {
  const copy = question("single_choice", true, false).withoutCorrection()

  expect(copy.answers.map(({ correct }) => correct)).toEqual([null, null])
  expect(copy.answerIds).toEqual([1, 2])
})

// ADR-0091 §4.3 puis ADR-0115
test("onze types, chacun délégué à sa classe de règles", () => {
  expect(Question.TYPES.map((type) => [type, Question.kindNameFor(type)])).toEqual([
    ["true_false", "choice"],
    ["single_choice", "choice"],
    ["multiple_correct_2", "choice"],
    ["multiple_correct_3", "choice"],
    ["fill_blank", "fill_blank"],
    ["numeric", "numeric"],
    ["ordering", "ordering"],
    ["matching", "matching"],
    ["select", "select"],
    ["written", "written"],
    ["notebook", "notebook"],
  ])
  const kinds = [Choice, Choice, Choice, Choice, FillBlank, Numeric, Ordering, Matching, Select, Written, Notebook]
  for (const [index, type] of Question.TYPES.entries()) expect(Question.kindFor(type)).toBe(kinds[index])
  expect(Question.kindFor("open")).toBeNull()
  expect(Question.kindNameFor(null)).toBeNull()
  expect(question("true_false", true, false).kindName).toBe("choice")
  expect(Question.EXPECTED).toBe(Choice.EXPECTED)
})

test("la marge et le côté droit d'une paire sont facultatifs", () => {
  const at = (id: number, position: number): Answer => new Answer({ id, position, content: "a", correct: true })

  expect(question("single_choice", true, false).numericTolerance).toBeNull()
  expect(at(1, 1).matchContent).toBeNull()
  expect(questionOf("ordering", [at(2, 3), at(3, 1), at(1, 2)]).idsByPosition).toEqual([3, 1, 2])
})

// ADR-0105 §4.4
test("imageErrors : description sans image, image sans texte de remplacement, ou rien", () => {
  const base = question("true_false", true, false)
  const image = (alt: string): ContentImage => new ContentImage({ publicId: "p", alt })

  expect(base.imageErrors).toEqual([])
  expect(base.with({ imageDescription: "Une pile" }).imageErrors).toEqual(["image_missing"])
  expect(base.with({ imageDescription: "  " }).imageErrors).toEqual([])
  expect(base.with({ image: image(" ") }).imageErrors).toEqual(["image_alt_blank"])
  expect(base.with({ imageDescription: "Une pile", image: image("Une pile") }).imageErrors).toEqual([])
  expect(base.with({ imageDescription: "Une pile" }).structureErrors).toEqual([])
})

// ADR-0115 §4
test("isAutoGraded : les types de réponse corrigée le sont, la réponse rédigée, le cahier et un type inconnu non", () => {
  const ungraded = [...Question.TYPES, "inconnu"].filter((type) => !question(type).isAutoGraded)
  expect(ungraded).toEqual(["written", "notebook", "inconnu"])
})

// CA-16
test("points, unité, début de phrase et grille ont des valeurs par défaut qui ne changent rien", () => {
  const plain = question("single_choice", true, false)
  const extras = { points: 2.5, unit: "cm", starter: "Non, car…", criteria: ["Je cite"] }

  expect(plain).toMatchObject({ points: 1, unit: null, starter: null, criteria: [] })
  expect(plain.structureErrors).toEqual([])
  expect(plain.with(extras)).toMatchObject(extras)
})

test("structure : points de 0,5 à 20 par demi-point", () => {
  const errorsFor = (points: number | null): string[] =>
    Question.structureErrorsFor({ questionType: "single_choice", answers: flagged(true, false), points })

  for (const points of [0.5, 1, 1.5, 3, 7, 19.5, 20]) expect([points, errorsFor(points)]).toEqual([points, []])
  for (const points of [0, 0.3, 0.4999, 20.5, 21, 25, -1, 1.25, Number.NaN, Number.POSITIVE_INFINITY, null])
    expect([points, errorsFor(points)]).toEqual([points, ["points_out_of_range"]])
})

test("structure : l'unité n'appartient qu'à une réponse chiffrée, le début de phrase et la grille qu'à une réponse rédigée", () => {
  const choice = question("single_choice", true, false)

  expect(choice.with({ unit: "cm" }).structureErrors).toEqual(["unit_not_allowed"])
  expect(choice.with({ starter: "Non, car…" }).structureErrors).toEqual(["starter_not_allowed"])
  expect(choice.with({ criteria: ["Critère"] }).structureErrors).toEqual(["criteria_not_allowed"])
  expect(choice.with({ unit: " ", starter: "", criteria: [] }).structureErrors).toEqual([])
})
