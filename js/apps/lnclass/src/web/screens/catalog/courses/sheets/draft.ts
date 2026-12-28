import type { ReactNode, RefObject } from "react"
import type { FillExercise, FillQuestion } from "#contracts/catalog/sheets.ts"

/** Ce que l'élève a fait d'un exercice de la feuille, tenu par `usePrepareSheet` (`prepare-sheet` de Rails). */
export type ExerciseDraft = {
  /** Corrigé et pas remis à blanc : verdicts montrés, réponses figées. */
  checked: boolean
  hintOpen: boolean
  /** Le refus de la dernière vérification, à la fin de l'exercice. */
  error: ReactNode
  isPicked(question: FillQuestion, index: number): boolean
  textOf(question: FillQuestion): string
  /** Coche une proposition ; une question à une seule réponse décoche les autres. */
  pick(question: FillQuestion, index: number): void
  type(question: FillQuestion, text: string): void
  toggleHint(): void
  /** « Refaire l'exercice » : à blanc, sans requête. */
  redo(): void
  refused(result: { status: number; data: unknown }): void
}

export type SheetDraft = {
  /** À poser sur la feuille : l'exercice visé par l'ancre y est ramené en haut pendant que les formules arrivent. */
  ref: RefObject<HTMLDivElement | null>
  of(exercise: FillExercise): ExerciseDraft
  /** « Recommencer cette notion / ce sujet ». */
  resetAll(): void
}
