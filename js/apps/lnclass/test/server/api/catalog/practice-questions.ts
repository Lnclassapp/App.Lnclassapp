import { NotionPractice } from "@lnclass/domain/catalog/entities/notion-practice"
import { CheckPractice } from "@lnclass/domain/catalog/use-cases/check-practice"

// Sans base : les écrans s'en servent aussi.
export const EXPLANATION = "On applique la méthode de la notion pas à pas, puis on vérifie le résultat obtenu."
const base = { explanation: EXPLANATION }
export type Raw = Record<string, unknown>

function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("valeur attendue, absente")
  return value
}

export const questions = {
  numeric: {
    ...base,
    content: "AN (cm) = ___",
    question_type: "numeric",
    unit: "cm",
    tolerance: 0.01,
    answers: [{ content: "4,8", blank: 0 }],
  },
  twoBlanks: {
    ...base,
    content: "AN (cm) = ___   MN (cm) = ___",
    question_type: "numeric",
    unit: "cm",
    tolerance: 0.01,
    hint: "Écris l'égalité des trois rapports.",
    answers: [
      { content: "4,8", blank: 0 },
      { content: "3", blank: 1 },
    ],
  },
  choice: {
    ...base,
    content: "Quelle est la racine carrée de 49 ?",
    question_type: "single_choice",
    answers: [
      { content: "7", correct: true },
      { content: "8", correct: false },
      { content: "6", correct: false },
    ],
  },
  ordering: {
    ...base,
    content: "Remets les étapes dans l'ordre.",
    question_type: "ordering",
    answers: ["Décomposer", "Séparer", "Calculer"].map((content) => ({ content })),
  },
  matching: {
    ...base,
    content: "Relie chaque racine à sa valeur.",
    question_type: "matching",
    answers: [9, 16, 25].map((square) => ({ content: `racine de ${square}`, match: String(Math.sqrt(square)) })),
  },
  fillBlank: {
    ...base,
    content: "Le côté opposé à l'angle droit s'appelle l'___.",
    question_type: "fill_blank",
    answers: [{ content: "hypoténuse" }],
  },
  written: { ...base, content: "Explique pourquoi la racine ne se distribue pas.", question_type: "written", answers: [] },
  notebook: { ...base, content: "Trace la figure sur ton cahier.", question_type: "notebook", answers: [] },
} satisfies Record<string, Raw>

/** Une liste déroulante : une proposition juste et une fausse par case. */
export const select = (blanks = 1): Raw => ({
  ...base,
  content: Array.from({ length: blanks }, () => "___").join(" et "),
  question_type: "select",
  answers: Array.from({ length: blanks }, (_, blank) => [
    { content: `juste ${blank}`, correct: true, blank },
    { content: `faux ${blank}`, correct: false, blank },
  ]).flat(),
})

export const rawPractice = (...given: Raw[]): Raw => ({
  statement: "Dans le triangle ABC, la droite (MN) est parallèle à (BC).",
  questions: given,
})
export const practiceOf = (...given: Raw[]): NotionPractice => present(NotionPractice.fromRaw(rawPractice(...given)))
export const digestOf = (...given: Raw[]): string => practiceOf(...given).digest
/** L'indice d'affichage de la proposition écrite au rang `id` : ce que la fiche envoie. */
export const displayIndex = (practice: NotionPractice, question: number, id: number): string =>
  String(CheckPractice.displayIds(practice.digest, present(practice.questions[question])).indexOf(id))
