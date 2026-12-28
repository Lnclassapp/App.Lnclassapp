import { describe, expect, test } from "vitest"
import { Exercise, type ExerciseFields } from "../../../src/assessment/entities/exercise.ts"
import type { Question } from "../../../src/assessment/entities/question.ts"
import { flagged, questionOf } from "./helpers.ts"

const question = (...flags: boolean[]): Question => questionOf("single_choice", flagged(...flags))
const build = (fields: Partial<ExerciseFields> = {}): Exercise =>
  new Exercise({
    id: 1,
    publicId: "ex1",
    title: " Mitose  et méiose ",
    statement: "  Lire  ",
    courseId: 1,
    essentialId: 1,
    exerciseType: "fixation",
    status: "draft",
    questions: [question(true, false)],
    ...fields,
  })

describe("exercice", () => {
  test("complet, il est valide ; titre sans changement de casse", () => {
    expect(build()).toMatchObject({ isValid: true, title: "Mitose et méiose", statement: "Lire" })
    expect(build({ statement: " " }).statement).toBeNull()
    expect(build({ statement: null }).statement).toBeNull()
  })

  test("exige titre borné, leçon, type et statut connus", () => {
    // Une donnée relue de la base peut sortir des types : le contrôle reste.
    const outside = (fields: object): Exercise => build(fields)
    const errorsOf = (exercise: Exercise): unknown => (exercise.isValid ? {} : exercise.errors.toRecord())

    expect(errorsOf(build({ title: null }))).toEqual({ title: ["blank"] })
    expect(errorsOf(build({ title: "é".repeat(150) }))).toEqual({})
    expect(errorsOf(build({ title: "a".repeat(151) }))).toEqual({ title: [{ code: "too_long", count: 150 }] })
    expect(errorsOf(build({ statement: "a".repeat(5000) }))).toEqual({})
    expect(errorsOf(build({ statement: "a".repeat(5001) }))).toEqual({ statement: [{ code: "too_long", count: 5000 }] })
    expect(errorsOf(build({ courseId: null }))).toEqual({ course_id: ["blank"] })
    expect(errorsOf(outside({ exerciseType: "examen" }))).toHaveProperty("exercise_type")
    expect(errorsOf(outside({ status: "brouillon" }))).toHaveProperty("status")
  })

  test("sans notion, il porte sur toute la leçon et reste valide", () => {
    expect(build().isLessonWide).toBe(false)
    expect(build({ essentialId: null })).toMatchObject({ isValid: true, isLessonWide: true })
  })

  test("publiable avec au moins une question, toutes bien construites", () => {
    expect(build().isPublishable).toBe(true)
    expect(build({ questions: null }).isPublishable).toBe(false)
    expect(build({ questions: [question(true, false), question(true, true)] }).isPublishable).toBe(false)
  })

  test("lisible si publié et parents publiés ; questions verrouillées dès une tentative", () => {
    expect(build({ status: "published", parentsPublished: true }).isReadableChainPublished).toBe(true)
    expect(build({ status: "published", parentsPublished: false }).isReadableChainPublished).toBe(false)
    expect(build({ parentsPublished: true }).isReadableChainPublished).toBe(false)
    expect([true, false].map((hasAttempts) => build().isQuestionsLocked({ hasAttempts }))).toEqual([true, false])
  })

  test("ADR-0105 : imageErrors numérote les questions dont l'image manque", () => {
    const missing = question(true, false).with({ imageDescription: "Une pile" })

    expect(build({ questions: [question(true, false), missing] }).imageErrors).toEqual({ 2: ["image_missing"] })
    expect(build().imageErrors).toEqual({})
  })

  // CA-28 (ADR-0115 §4) : un exercice publiable a au moins une question corrigée automatiquement.
  test("seulement des réponses rédigées ou du cahier : pas publiable", () => {
    const [written, notebook] = ["written", "notebook"].map((type) => questionOf(type, [], { explanation: "Corrigé" })) as [
      Question,
      Question,
    ]

    expect(build({ questions: [written] }).isPublishable).toBe(false)
    expect(build({ questions: [written, notebook] }).isPublishable).toBe(false)
    expect(build({ questions: [written, notebook, question(true, false)] }).isPublishable).toBe(true)
    expect(build({ questions: [written, question(true, true)] }).isPublishable).toBe(false)
  })

  test("le sujet en blocs est facultatif, non validé ici", () => {
    expect(build().statementBlocks).toBeNull()
    expect(build({ statementBlocks: [{ type: "paragraph" }] }).statementBlocks).toEqual([{ type: "paragraph" }])
    expect(build({ statementBlocks: [{ type: "inconnu" }] }).isValid).toBe(true)
  })

  // ADR-0121 §4
  test("indice facultatif, nettoyé, de 400 caractères au plus ; sujet de devoir", () => {
    expect(build()).toMatchObject({ isValid: true, hint: null, subjectId: null })
    expect(build({ hint: "  Écris les côtés.\n" }).hint).toBe("Écris les côtés.")
    expect(build({ hint: "   " }).hint).toBeNull()
    expect(build({ hint: "a".repeat(400) }).isValid).toBe(true)
    expect(build({ hint: "a".repeat(401) }).isValid).toBe(false)
    expect(build({ subjectId: 7 }).subjectId).toBe(7)
  })
})
