import type { PostedAnswer, PostedAnswers } from "#contracts/assessment/exercise-copies.ts"

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
/** { nom du champ : ses valeurs, dans l'ordre } ; pour une case ou un bouton radio, les seules valeurs cochées. */
export type Draft = Readonly<Record<string, readonly string[]>>

/** Le début du nom des champs d'une question. */
export const answerName = (question: number | string): string => `copy[answers][${question}]`
const ANSWER_FIELD = /^copy\[answers\]\[([^\]]+)\]\[(\w+)\](?:\[(\d*)\])?$/

/** Les champs de réponse, dans l'ordre du formulaire. */
export const fieldsOf = (root: ParentNode): Field[] =>
  [...root.querySelectorAll<Field>("input, select, textarea")].filter((field) => ANSWER_FIELD.test(field.name))
const isTick = (field: Field): field is HTMLInputElement => field.type === "checkbox" || field.type === "radio"

export function draftOf(root: ParentNode): Draft {
  const draft: Record<string, string[]> = {}
  for (const field of fieldsOf(root)) {
    draft[field.name] ??= []
    if (!isTick(field) || (field as HTMLInputElement).checked) draft[field.name]?.push(field.value)
  }
  return draft
}

/** Le brouillon gardé par le navigateur ; illisible, il vaut « rien de gardé ». */
export function parseDraft(text: string | null): Draft | null {
  let kept: unknown
  try {
    kept = JSON.parse(text ?? "null")
  } catch {
    return null // texte abîmé
  }
  if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return null
  return Object.fromEntries(
    Object.entries(kept).flatMap(([name, values]) =>
      Array.isArray(values) ? [[name, values.map((value) => (typeof value === "string" ? value : ""))]] : [],
    ),
  )
}

/** Les réponses par question. Les valeurs vides d'une liste restent : elles disent le rang de l'élément non relié. */
export function answersIn(draft: Draft): PostedAnswers {
  const answers: Record<string, PostedAnswer> = {}
  for (const [name, values] of Object.entries(draft)) {
    const [, question, field, blank] = ANSWER_FIELD.exec(name) ?? []
    if (question === undefined) continue
    const answer = answers[question] ?? {}
    const [value = ""] = values
    if (field === "blanks" && blank) answers[question] = { ...answer, blanks: { ...answer.blanks, [blank]: value } }
    else if (field === "display_order") answers[question] = { ...answer, display_order: values }
    else if (field === "response_text") answers[question] = { ...answer, response_text: value }
  }
  return answers
}

/** Une question est répondue quand sa saisie est complète (UDR-0087 §3.4) ; un ordre l'est toujours. */
export function isAnswered(question: ParentNode): boolean {
  const expected = question.querySelector<HTMLElement>("[data-expected-count]")
  if (expected) return question.querySelectorAll("input[type=checkbox]:checked").length === Number(expected.dataset.expectedCount)
  const fields = fieldsOf(question)
  if (fields.some((field) => field.type === "radio")) return fields.some((field) => isTick(field) && field.checked)
  return fields.length > 0 && fields.every((field) => field.value.trim() !== "" && field.validity.valid)
}

/** Les questions qui comptent (`data-counted`) et restent sans réponse complète. */
export const emptyQuestions = (root: ParentNode): Element[] =>
  [...root.querySelectorAll("[data-counted]")].filter((question) => !isAnswered(question))
