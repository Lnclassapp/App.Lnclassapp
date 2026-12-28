import { describe, expect, it } from "vitest"
import { Question } from "../../../src/assessment/entities/question.ts"
import { NotionPractice } from "../../../src/catalog/entities/notion-practice.ts"
import { type Json, times, without } from "./fixtures.ts"

const HINT = "Écris l'égalité des trois rapports."
const question = (changes: Json = {}): Json => ({
  content: "AN (cm) = ___",
  question_type: "numeric",
  unit: "cm",
  tolerance: 0.01,
  hint: HINT,
  explanation: "AN = AC × AM / AB = 4,8 cm, par le théorème de Thalès.",
  answers: [{ content: "4,8", correct: true, blank: 0 }],
  ...changes,
})
const choice = (changes: Json = {}): Json => ({
  content: "Combien font 2 + 2 ?",
  question_type: "single_choice",
  explanation: "On additionne les deux termes : 2 + 2 = 4, la bonne réponse est donc 4.",
  answers: [
    { content: "4", correct: true },
    { content: "5", correct: false },
  ],
  ...changes,
})
const STATEMENT = "Les droites (MN) et (BC) sont parallèles."
const raw = (changes: Json = {}): Json => ({ statement: STATEMENT, questions: [question(), choice()], ...changes })
const ofChoice = (changes: Json) => raw({ questions: [choice(changes)] })
const withBlank = (blank: unknown) =>
  ofChoice({
    answers: [
      { content: "4", correct: true, blank },
      { content: "5", correct: false },
    ],
  })

const paths = (value: unknown) => NotionPractice.errorsFor(value).map(([path, code]) => [path, code])
const practiceOf = (value: unknown): NotionPractice => {
  const practice = NotionPractice.fromRaw(value)
  if (practice === null) throw new Error("entraînement attendu")
  return practice
}

describe("errorsFor", () => {
  it.each<[string, unknown]>([
    ["un entraînement complet", raw()],
    ["6 questions", raw({ questions: times(6, () => choice()) })],
    ["1 question", raw({ questions: [choice()] })],
    ["un indice de 500 caractères", ofChoice({ hint: "a".repeat(500) })],
    ["sans énoncé commun", without(raw(), "statement")],
  ])("accepte %s", (_, value) => expect(paths(value)).toEqual([]))

  it.each<[string, unknown, string, string]>([
    ["un texte", "texte", "$", "schema"],
    ["une liste", [], "$", "schema"],
    ["aucune question", raw({ questions: [] }), "questions", "invalid_count"],
    ["des questions absentes", raw({ questions: null }), "questions", "invalid_count"],
    ["7 questions", raw({ questions: times(7, () => choice()) }), "questions", "invalid_count"],
    // L'entraînement n'est pas noté et ne porte aucun fichier.
    ["points", raw({ questions: [question({ points: "x" })] }), "questions[0].points", "invalid_value"],
    ["image", raw({ questions: [question({ image: "x" })] }), "questions[0].image", "invalid_value"],
    ["criteria", raw({ questions: [question({ criteria: "x" })] }), "questions[0].criteria", "invalid_value"],
    ["un QCM à une proposition", ofChoice({ answers: [{ content: "4", correct: true }] }), "questions[0].answers", "question_structure"],
    ["un type inconnu", ofChoice({ question_type: "poem" }), "questions[0].question_type", "invalid_value"],
    ["une marge hors chiffré", ofChoice({ tolerance: 1 }), "questions[0].tolerance", "question_structure"],
    [
      "un côté droit hors relier",
      ofChoice({
        answers: [
          { content: "4", correct: true, match: "x" },
          { content: "5", correct: false },
        ],
      }),
      "questions[0].answers",
      "question_structure",
    ],
    ["des réponses absentes", ofChoice({ answers: null }), "questions[0].answers", "schema"],
    ["un corrigé vide", ofChoice({ explanation: " " }), "questions[0].explanation", "blank"],
    ["un corrigé trop court", ofChoice({ explanation: "court" }), "questions[0].explanation", "too_short"],
    ["un corrigé de 2 001 caractères", ofChoice({ explanation: "a".repeat(2_001) }), "questions[0].explanation", "too_long"],
    ["un indice de 501 caractères", ofChoice({ hint: "a".repeat(501) }), "questions[0].hint", "too_long"],
    ["un indice qui n'est pas un texte", ofChoice({ hint: 4 }), "questions[0].hint", "schema"],
    ["la case 6", withBlank(6), "questions[0].answers[0].blank", "invalid_value"],
    ["la case -1", withBlank(-1), "questions[0].answers[0].blank", "invalid_value"],
    ["une case en texte", withBlank("0"), "questions[0].answers[0].blank", "schema"],
    ["un énoncé de 1 201 caractères", raw({ statement: "a".repeat(1_201) }), "statement", "too_long"],
    ["un énoncé qui n'est pas un texte", raw({ statement: 3 }), "statement", "schema"],
    ["une question qui n'est pas un objet", raw({ questions: ["texte"] }), "questions[0]", "schema"],
    ["une réponse qui n'est pas un objet", ofChoice({ answers: [3] }), "questions[0].answers", "schema"],
  ])("refuse %s, sans lever", (_, value, path, code) => expect(paths(value)).toEqual([[path, code]]))

  it("vérifie le type de chaque clé facultative", () =>
    expect(paths(ofChoice({ tolerance: "x", unit: 3, starter: 4 }))).toEqual([
      ["questions[0].tolerance", "schema"],
      ["questions[0].unit", "schema"],
      ["questions[0].starter", "schema"],
    ]))

  it("refuse une question ou une proposition vide", () => {
    const blank = ofChoice({
      content: " ",
      answers: [
        { content: "", correct: true },
        { content: "5", correct: false },
      ],
    })
    expect(paths(blank)).toEqual(
      expect.arrayContaining([
        ["questions[0].content", "blank"],
        ["questions[0].answers[0].content", "blank"],
      ]),
    )
  })
})

describe("fromRaw", () => {
  it("construit des questions d'évaluation dont l'identifiant est la position", () => {
    const practice = practiceOf(raw())
    expect(practice.statement).toBe(STATEMENT)
    expect(practice.questions.map(({ id }) => id)).toEqual([0, 1])
    expect(practice.questions[0]).toBeInstanceOf(Question)
    expect(practice.questions[0]?.hint).toBe(HINT)
    expect(practice.questions[0]?.answers[0]?.blank).toBe(0)
  })

  it("rend null pour ce qui n'est pas un objet", () => {
    expect(NotionPractice.fromRaw(null)).toBeNull()
    expect(NotionPractice.fromRaw("texte")).toBeNull()
  })

  it("l'empreinte est stable : l'ordre des clés ne la change pas, le contenu oui", () => {
    const reversed = (hash: Json): Json => Object.fromEntries(Object.entries(hash).reverse())
    const { digest } = practiceOf(raw())
    expect(digest).toMatch(/^[0-9a-f]{16}$/)
    expect(practiceOf({ ...reversed(raw()), questions: [reversed(question()), reversed(choice())] }).digest).toBe(digest)
    expect(practiceOf(JSON.parse(JSON.stringify(raw()))).digest).toBe(digest)
    expect(practiceOf(raw({ statement: "Autre" })).digest).not.toBe(digest)
  })

  // Une empreinte différente de celle de Rails refuserait (« changed ») les fiches déjà affichées ou gardées hors ligne.
  it("l'empreinte est celle de Ruby", () => expect(practiceOf(raw()).digest).toBe("50e1fab2ddd8de81"))
})

describe("withoutCorrection", () => {
  it("ne garde ni correct, ni explication, ni réponses saisies", () => {
    const shown = practiceOf(raw()).withoutCorrection()
    const [number, pick] = shown.questions
    expect(number?.answers).toEqual([]) // un chiffré perd sa valeur attendue
    expect(number?.explanation).toBeNull()
    expect(number?.hint).toBe(HINT) // l'indice n'est pas une réponse
    expect(pick?.answers.map(({ content, correct }) => [content, correct])).toEqual([
      ["4", null],
      ["5", null],
    ])
    expect(pick?.explanation).toBeNull()
    expect(shown.digest).toBe(practiceOf(raw()).digest)
  })

  it("vide aussi un texte à trous et garde les options d'une liste", () => {
    const explanation = "Il a un angle droit : il est rectangle, donc ABC l'est."
    const fill = {
      content: "Le triangle est ___.",
      question_type: "fill_blank",
      explanation,
      answers: [{ content: "rectangle", correct: true }],
    }
    const select = {
      content: "Il est ___.",
      question_type: "select",
      explanation,
      answers: [
        { content: "rectangle", correct: true },
        { content: "isocèle", correct: false },
      ],
    }
    const [first, last] = practiceOf(raw({ questions: [fill, select] })).withoutCorrection().questions
    expect(first?.answers).toEqual([])
    expect(last?.answers.map(({ content, correct }) => [content, correct])).toEqual([
      ["rectangle", null],
      ["isocèle", null],
    ])
  })
})
