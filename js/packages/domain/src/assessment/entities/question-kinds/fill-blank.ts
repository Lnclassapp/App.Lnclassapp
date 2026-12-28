import { isEmptyText, reduceSpaces, strip } from "../text.ts"
import { Blanks } from "./blanks.ts"
import { listOf, type QuestionKind } from "./question-kind.ts"

const ACCEPTED = { min: 1, max: 5 }
// Apostrophes typographiques du clavier d'un téléphone (’ ‘ ʼ) : la même que celle de l'enseignant.
const APOSTROPHES = /[\u2019\u2018\u02bc]/g
// Tirets Unicode (‐ ‑ ‒ – — ―) et le moins (−) : le trait d'union du clavier.
const DASHES = /[\u2010-\u2015\u2212]/g

/** Caractère par caractère, comme Ruby : JavaScript change un sigma final (Σ → ς), Ruby non. */
const downcase = (text: string): string => Array.from(text, (character) => character.toLowerCase()).join("")

export const FillBlank = {
  MARKER: Blanks.MARKER,
  ACCEPTED,
  AUTO_GRADED: true,
  INPUT: "response_text",
  INVALID: { response_text: ["blank_text"] },

  /** Sans majuscules, accents, ligatures ni espaces en trop. Aucune distance d'édition : « Abidjn » n'est pas « Abidjan ». */
  normalize(text: string | number | null | undefined): string {
    const bare = downcase(
      String(text ?? "")
        .normalize("NFD")
        .replace(/\p{Mn}/gu, ""),
    )
    const unified = bare.replace(/œ/g, "oe").replace(/æ/g, "ae").replace(APOSTROPHES, "'").replace(DASHES, "-")
    return strip(reduceSpaces(unified))
  },

  /**
   * Une case : `___` une fois, de 1 à 5 réponses acceptées. Plusieurs cases : autant de `___` que de cases, chacune avec ses
   * propres réponses (de 1 à 5), distinctes entre elles.
   */
  structureErrors({ content, answers }): string[] {
    const cases = Blanks.cases(answers)
    const errors = Blanks.layoutErrors(content, cases)
    if (cases.length === 1 && Blanks.markers(content) !== 1) errors.push("blank_marker")
    for (const accepted of cases) {
      if (accepted.length < ACCEPTED.min || accepted.length > ACCEPTED.max)
        errors.push(accepted.length === 0 && cases.length > 1 ? "blank_without_answer" : "accepted_answers_count")
      if (FillBlank.hasDuplicates(accepted.map((answer) => answer.content))) errors.push("duplicate_accepted")
    }
    return [...new Set(errors)]
  },

  /** duplicates? : deux textes non vides, égaux une fois normalisés. */
  hasDuplicates(texts: readonly (string | null)[]): boolean {
    const normalized = texts.map(FillBlank.normalize).filter((text) => text !== "")
    return new Set(normalized).size !== normalized.length
  },

  /** Une case : un texte non vide. Plusieurs cases : un texte par case, vide admis (la case est alors fausse). */
  isWellFormed(question, response): boolean {
    if (question.blanks === 1 && (response === null || typeof response === "string")) return !isEmptyText(FillBlank.normalize(response))

    const texts = typeof response === "string" ? null : response
    return texts !== null && texts.length === question.blanks && texts.every((text) => typeof text === "string")
  },

  blankResults(question, response): boolean[] {
    const texts = listOf(response)
    return Blanks.cases(question.answers).map((accepted, index) => {
      const given = FillBlank.normalize(texts[index])
      return given !== "" && accepted.some((answer) => FillBlank.normalize(answer.content) === given)
    })
  },

  isCorrect: (question, response): boolean => FillBlank.blankResults(question, response).every(Boolean),
} as const satisfies QuestionKind & Record<string, unknown>
