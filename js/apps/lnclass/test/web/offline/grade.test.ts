import { gradeCopy } from "@lnclass/grader"
import { describe, expect, it } from "vitest"
import type { OfflinePackQuestion } from "#contracts/assessment/offline-packs.ts"
import { earnsGrade, gradeOf } from "#web/screens/offline/grade.ts"

const written = (id: number, kind: OfflinePackQuestion["kind"] = "written"): OfflinePackQuestion => ({
  id,
  kind,
  question_type: kind,
  content: "Explique",
  explanation: "Corrigé type",
  points: "1.0",
  unit: null,
  numeric_tolerance: null,
  answers: [],
  display: [],
})
const numeric = (id: number): OfflinePackQuestion => ({
  ...written(id, "numeric"),
  answers: [{ position: 1, content: "4", match_content: null, correct: true, blank: 0 }],
})
const earned = (questions: OfflinePackQuestion[], responses: Record<string, unknown>) =>
  earnsGrade({ questions }, gradeCopy(questions, responses))

describe("la note lue sans réseau, avec la règle du serveur", () => {
  it("la moitié des questions répondues suffit, même tout faux ; en dessous, pas de note", () => {
    const questions = [numeric(1), numeric(2), numeric(3), numeric(4)]
    const wrong = { response_text: "9" }
    expect(earned(questions, { 1: wrong, 2: wrong })).toBe(true)
    expect(earned(questions, { 1: wrong })).toBe(false)
    expect(earned(questions, {})).toBe(false)
  })

  it("les questions du cahier comptent ; une réponse illisible, que le serveur ne range pas, ne compte pas", () => {
    expect(earned([numeric(1), written(2, "notebook")], {})).toBe(true)
    expect(earned([numeric(1), written(2)], { 2: { response_text: "x".repeat(2001) } })).toBe(false)
  })

  it("arrondie comme partout : 68 % se lit 14/20 ; une copie d'avant la marque garde sa note", () => {
    expect(gradeOf(68, true)).toBe(14)
    expect(gradeOf(68, undefined)).toBe(14)
    expect(gradeOf(20, false)).toBeNull()
  })

  it("le serveur a compté plus que le téléphone : au-dessus du seuil, sa note se dit malgré la marque", () => {
    expect(gradeOf(50, false)).toBe(10)
    expect(gradeOf(47, false)).toBeNull()
  })
})
