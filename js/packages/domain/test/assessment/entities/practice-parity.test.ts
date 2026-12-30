import { expect, test } from "vitest"
import { Question } from "../../../src/assessment/entities/question.ts"
import { NotionPractice } from "../../../src/catalog/entities/notion-practice.ts"
import { PracticeGrading } from "../../../src/catalog/entities/practice-grading.ts"
import { inBlanks } from "./helpers.ts"

type Raw = { content: string; question_type: string; unit?: string; tolerance?: number; answers: string[][] }
const numeric = { question_type: "numeric", unit: "cm", tolerance: 0.01 }

/** Les verdicts de la fiche, jugés par la même classe que CheckPractice. */
function practiceVerdicts({ answers, ...raw }: Raw, texts: string[]): readonly string[] | undefined {
  const practice = NotionPractice.fromRaw({
    statement: "Dans le triangle ABC, la droite (MN) est parallèle à (BC).",
    questions: [
      {
        ...raw,
        explanation: "Pose l'égalité.",
        answers: answers.flatMap((accepted, blank) => accepted.map((content) => ({ content, correct: true, blank }))),
      },
    ],
  })
  if (practice === null) throw new Error("entraînement illisible")
  const responses = { "0": { blanks: { ...texts } } }
  const result = new PracticeGrading().call({ notion: { name: "N", practice }, digest: practice.digest, responses })
  return result.ok ? result.value.questions[0]?.verdicts : undefined
}

const copyQuestion = ({ content, question_type: questionType, unit = "", tolerance = 0, answers }: Raw): Question =>
  new Question({
    id: 1,
    position: 1,
    content,
    explanation: null,
    questionType,
    answers: inBlanks(...answers),
    numericTolerance: tolerance,
    unit,
  })

/** SubmitExerciseCopy refuse une saisie mal formée et corrige le reste. */
function copyVerdict(question: Question, text: string): string {
  if (text.trim() === "") return "blank"
  return question.isWellFormed(text) && question.isCorrect(text) ? "correct" : "wrong"
}

// CA-5, ADR entraînement corrigé sans trace §7 : les deux se jugent avec les règles de Question.
test.each<[string, Raw, string[], string[]]>([
  [
    "un chiffré",
    { ...numeric, content: "AN (cm) = ___", answers: [["4,8"]] },
    ["4,8", "4.8", "4,8 cm", " 4,81 ", "4,9", "-4,8", "1 000", "abc", "", "4,8 m", "4,8cm"],
    ["correct", "correct", "correct", "correct", "wrong", "wrong", "wrong", "wrong", "blank", "wrong", "correct"],
  ],
  [
    "un texte à trous",
    { question_type: "fill_blank", content: "Le côté opposé à l'angle droit s'appelle l'___.", answers: [["hypoténuse"]] },
    ["hypoténuse", "HYPOTENUSE", "  hypoténuse  ", "hypotenuse ", "hypoténus", "autre", ""],
    ["correct", "correct", "correct", "correct", "wrong", "wrong", "blank"],
  ],
])("%s reçoit le même verdict dans la fiche et dans la copie notée", (_name, raw, inputs, expected) => {
  const question = copyQuestion(raw)

  expect(inputs.map((text) => copyVerdict(question, text))).toEqual(expected)
  expect(inputs.map((text) => practiceVerdicts(raw, [text]))).toEqual(expected.map((verdict) => [verdict]))
})

test("une question à plusieurs cases reçoit les verdicts par case de blankResults", () => {
  const raw = { ...numeric, content: "AN (cm) = ___   MN (cm) = ___", answers: [["4,8"], ["3"]] }
  const inputs = [
    ["4,8", "3"],
    ["4,8 cm", "2"],
    ["x", "3 cm"],
  ]
  const expected = inputs.map((texts) =>
    copyQuestion(raw)
      .blankResults(texts)
      .map((isRight) => (isRight ? "correct" : "wrong")),
  )

  expect(expected).toEqual([
    ["correct", "correct"],
    ["correct", "wrong"],
    ["wrong", "correct"],
  ])
  expect(inputs.map((texts) => practiceVerdicts(raw, texts))).toEqual(expected)
})
