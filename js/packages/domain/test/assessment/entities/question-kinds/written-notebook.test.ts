import { describe, expect, test } from "vitest"
import { Question, type QuestionFields } from "../../../../src/assessment/entities/question.ts"
import { Notebook } from "../../../../src/assessment/entities/question-kinds/notebook.ts"
import { Written } from "../../../../src/assessment/entities/question-kinds/written.ts"
import { flagged, questionOf } from "../helpers.ts"

const builder =
  (type: string) =>
  (fields: Partial<QuestionFields> = {}): Question =>
    questionOf(type, [], { content: "Justifie.", explanation: "Corrigé type.", ...fields })

// ADR-0115 §4 et menace.md (W1 à W5, I3 à I6)
describe("réponse rédigée", () => {
  const question = builder("written")

  test("jamais corrigée automatiquement, jamais juste", () => {
    expect([Written.AUTO_GRADED, Written.INPUT, Written.INVALID]).toEqual([false, "response_text", { response_text: ["invalid"] }])
    expect(Question.kindFor("written")).toBe(Written)
    expect(Question.kindNameFor("written")).toBe("written")
    expect(question().isAutoGraded).toBe(false)
    expect(question().isCorrect("Non, car AM/AB")).toBe(false)
    expect(question().isCorrect("")).toBe(false)
  })

  // CA-22, W1 et W2 : le domaine ne transforme jamais le texte, c'est la vue qui l'échappe.
  test("bien formée jusqu'à 2 000 caractères, texte vide et HTML admis", () => {
    for (const text of ["", "é".repeat(2000), "😀".repeat(2000), "Non, car <b>AM/AB</b> <script>alert(1)</script>"])
      expect(question().isWellFormed(text)).toBe(true)
    expect(question().isWellFormed("é".repeat(2001))).toBe(false)
  })

  test.each([["Non\0 car"], ["Non\ud800 car"], [null], [[1]]])(
    "un octet nul, un texte mal encodé ou autre chose est refusé : %j",
    (text) => {
      expect(question().isWellFormed(text)).toBe(false)
    },
  )

  test.each<[string, Partial<QuestionFields>, string[]]>([
    ["complète", {}, []],
    ["sans corrigé type", { explanation: null }, ["explanation_required"]],
    ["corrigé type blanc", { explanation: "  " }, ["explanation_required"]],
    ["avec une proposition", { answers: flagged(true) }, ["answers_not_allowed"]],
    ["début de phrase", { starter: "Non, car…" }, []],
    ["début de phrase de 150", { starter: "a".repeat(150) }, []],
    ["début de phrase de 151", { starter: "a".repeat(151) }, ["starter_too_long"]],
    ["début de phrase blanc", { starter: "  " }, []],
    ["8 critères", { criteria: Array(8).fill("Je cite la propriété") }, []],
    ["critère de 150", { criteria: ["a".repeat(150)] }, []],
    ["9 critères", { criteria: Array(9).fill("Critère") }, ["criteria_too_many"]],
    ["critère de 151", { criteria: ["a".repeat(151)] }, ["criteria_too_long"]],
    ["critère vide", { criteria: ["Critère", " "] }, ["criteria_blank"]],
  ])("structure : %s", (_name, fields, errors) => {
    expect(question(fields).structureErrors).toEqual(errors)
  })
})

// ADR-0115 §4
describe("travail sur le cahier", () => {
  const question = builder("notebook")

  test("aucune réponse, jamais corrigé automatiquement, jamais juste", () => {
    expect([Notebook.AUTO_GRADED, Notebook.INPUT, Notebook.INVALID]).toEqual([false, "none", {}])
    expect(Question.kindFor("notebook")).toBe(Notebook)
    expect(Question.kindNameFor("notebook")).toBe("notebook")
    expect(question().isAutoGraded).toBe(false)
    expect(question().isWellFormed(null)).toBe(true)
    expect(question().isCorrect(null)).toBe(false)
  })

  test.each<[string, Partial<QuestionFields>, string[]]>([
    ["complète", {}, []],
    ["sans corrigé type", { explanation: null }, ["explanation_required"]],
    ["avec une proposition", { answers: flagged(true) }, ["answers_not_allowed"]],
    ["avec un début de phrase", { starter: "Non, car…" }, ["starter_not_allowed"]],
    ["avec une grille", { criteria: ["Critère"] }, ["criteria_not_allowed"]],
  ])("structure : %s", (_name, fields, errors) => {
    expect(question(fields).structureErrors).toEqual(errors)
  })
})
