import type { Question } from "../question.ts"
import { Blanks } from "./blanks.ts"
import { FillBlank } from "./fill-blank.ts"
import { isSameList, listOf, type QuestionKind, type QuestionResponse } from "./question-kind.ts"

const OPTIONS = { min: 2, max: 10 }

export const Select = {
  AUTO_GRADED: true,
  OPTIONS,
  INPUT: "answer_ids",
  INVALID: { answer_ids: ["wrong_selection"] },

  /**
   * Chaque case a ses propositions : de 2 à 10, une seule correcte, distinctes (deux entrées égales ne se corrigent pas) et non
   * vides. Une case : `___` au plus une fois ; plusieurs : autant de `___` que de cases.
   */
  structureErrors({ content, answers }): string[] {
    const cases = Blanks.cases(answers)
    const errors = Blanks.layoutErrors(content, cases)
    if (cases.length === 1 && Blanks.markers(content) > 1) errors.push("blank_marker")
    for (const options of cases) {
      const isMissing = options.length === 0 && cases.length > 1
      const contents = options.map((option) => option.content)
      if (options.length < OPTIONS.min || options.length > OPTIONS.max) errors.push(isMissing ? "blank_without_answer" : "options_count")
      if (options.filter(({ correct }) => correct).length !== 1 && !isMissing) errors.push("wrong_correct_count")
      if (contents.some((text) => FillBlank.normalize(text) === "")) errors.push("blank_option")
      if (FillBlank.hasDuplicates(contents)) errors.push("duplicate_options")
    }
    return [...new Set(errors)]
  },

  /** Une proposition par case, chacune de sa case ; avec plusieurs cases, null est une case laissée vide. */
  isWellFormed(question, response): boolean {
    const ids = listOf(response)
    const known: readonly unknown[] = question.answerIds
    if (question.blanks === 1) return ids.length === 1 && known.includes(ids[0])

    const cases = Blanks.cases(question.answers)
    return ids.length === cases.length && ids.every((id, index) => id === null || cases[index]?.some((option) => option.id === id) === true)
  },

  /** La proposition choisie est la correcte de sa case. */
  blankResults(question, response): boolean[] {
    const chosen = listOf(response)
    return Blanks.cases(question.answers).map((options, index) => {
      const id = chosen[index] ?? null
      return id !== null && options.find(({ correct }) => correct)?.id === id
    })
  },

  blankTexts(question: Question, response: QuestionResponse): string[] {
    const contents = new Map<unknown, string>(question.answers.map(({ id, content }) => [id, content]))
    return listOf(response).map((id) => contents.get(id) ?? "")
  },

  isCorrect(question, response): boolean {
    if (question.blanks === 1) return isSameList(listOf(response), question.correctAnswerIds)

    return Select.blankResults(question, response).every(Boolean)
  },
} as const satisfies QuestionKind & Record<string, unknown>
