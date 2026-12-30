// Les réponses de l'élève, dans la forme que Rails lit : des rangs d'affichage en texte, jamais un identifiant.
import type { ExercisePack, PackAnswer, PackQuestion, PostedAnswer } from "@lnclass/trial-contract"

export type Answers = Record<string, PostedAnswer>
export type Shown = { index: number; answer: PackAnswer }

const EXPECTED: Record<string, number> = { true_false: 1, single_choice: 1, multiple_correct_2: 2, multiple_correct_3: 3 }
const BLANK_KINDS = ["numeric", "fill_blank", "select"]

export const expectedCount = (question: PackQuestion): number => EXPECTED[question.question_type] ?? 1

/** Les propositions dans l'ordre affiché ; `index` est ce qui part au serveur. */
export function shown(question: PackQuestion): Shown[] {
  return question.display.flatMap((rank, index) => {
    const answer = question.answers[rank]
    return answer ? [{ index, answer }] : []
  })
}

export const byPosition = (question: PackQuestion): PackAnswer[] => [...question.answers].sort((a, b) => a.position - b.position)

export const blankCount = (question: PackQuestion): number => Math.max(0, ...question.answers.map((answer) => answer.blank)) + 1

export const isMultiBlank = (question: PackQuestion): boolean => BLANK_KINDS.includes(question.kind) && blankCount(question) > 1

export const isCounted = (question: PackQuestion): boolean => question.kind !== "written" && question.kind !== "notebook"

/** L'ordre de départ est déjà une réponse, comme sur le site : sans un geste, il part tel quel. */
export function startingAnswers(pack: ExercisePack): Answers {
  const orderings = pack.questions.filter((question) => question.kind === "ordering")
  return Object.fromEntries(
    orderings.map((question) => [String(question.id), { display_order: question.display.map((_, index) => String(index)) }]),
  )
}

export function isAnswered(question: PackQuestion, answer: PostedAnswer | undefined): boolean {
  if (!answer) return false
  if (isMultiBlank(question)) return Object.values(answer.blanks ?? {}).filter((text) => text.trim() !== "").length === blankCount(question)
  if (question.kind === "choice") return (answer.display_order ?? []).length === expectedCount(question)
  const order = answer.display_order ?? []
  if (order.length > 0) return order.every((index) => index !== "")
  return (answer.response_text ?? "").trim() !== ""
}

export const countAnswered = (questions: readonly PackQuestion[], answers: Answers): number =>
  questions.filter((question) => isAnswered(question, answers[String(question.id)])).length

const indexOf = (question: PackQuestion, wanted: PackAnswer): string => String(question.display.indexOf(question.answers.indexOf(wanted)))

function solution(question: PackQuestion): PostedAnswer | null {
  if (question.kind === "written") return { response_text: "Réponse de l'essai." }
  if (question.kind === "notebook") return null
  if (question.kind === "ordering" || question.kind === "matching")
    return { display_order: byPosition(question).map((answer) => indexOf(question, answer)) }

  const right = question.answers.filter((answer) => answer.correct)
  const value = (answer: PackAnswer) => (question.kind === "select" ? indexOf(question, answer) : answer.content)
  if (isMultiBlank(question)) return { blanks: Object.fromEntries(right.map((answer) => [String(answer.blank), value(answer)])) }
  if (question.kind === "choice" || question.kind === "select") return { display_order: right.map((answer) => indexOf(question, answer)) }
  return { response_text: right[0]?.content ?? "" }
}

/** La copie toute faite du lien de mesure : juste partout, pour que la note du serveur se vérifie d'un coup d'œil. */
export function readyMadeAnswers(pack: ExercisePack): Answers {
  return Object.fromEntries(
    pack.questions.flatMap((question) => {
      const answer = solution(question)
      return answer ? [[String(question.id), answer]] : []
    }),
  )
}
