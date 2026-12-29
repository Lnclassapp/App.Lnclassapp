import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import type { FigureModel, PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"

/** Ce que l'enseignant et l'équipe lisent en plus (RevealAnswersPolicy) ; un élève ne reçoit jamais cet objet. */
export type SheetCorrection = {
  readonly explanation: string | null
  /** La grille d'une réponse rédigée. */
  readonly criteria: readonly string[]
  /** Les réponses attendues, hors propositions : elles disent la leur par `correct`. */
  readonly answers: readonly { readonly content: string; readonly matchContent: string | null }[]
  readonly numericTolerance: number | null
}

/** Une question de la feuille. Aucun identifiant : elle est son numéro, et le mélange est celui de l'exercice (ADR-0091 §4.4). */
export type SheetQuestion = Pick<PlayQuestion, "number" | "kind" | "content" | "items" | "prompts" | "image" | "unit" | "starter"> & {
  readonly type: string
  /** Les propositions (choice, select) ; correct : null sans correction. */
  readonly answers: readonly { readonly content: string; readonly correct: boolean | null }[]
  readonly correction: SheetCorrection | null
}

export type ExerciseTarget = {
  readonly publicId: string
  readonly name: string
  readonly needsSessionDays: boolean
  /** null : pas encore assigné. */
  readonly assignmentPublicId: string | null
  readonly dueOn: string | null
}

/** GET /exercises/:public_id */
export type ExerciseModel = {
  readonly publicId: string
  readonly title: string
  readonly type: string
  readonly course: { readonly slug: string; readonly name: string }
  /** null : un exercice de toute la leçon. */
  readonly essential: { readonly slug: string; readonly name: string } | null
  readonly statement: string
  readonly statementBlocks: readonly unknown[]
  readonly figure: FigureModel | null
  readonly questions: readonly SheetQuestion[]
  /** Le barème, seulement si une question ne vaut pas 1 point. */
  readonly scale: number | null
  /** L'équipe seule. */
  readonly status: string | null
  /** L'élève qui peut faire l'exercice. */
  readonly progress: {
    readonly startedSessionPublicId: string | null
    readonly isDone: boolean
    /** La meilleure note et la médaille détenue (UDR-0207) ; sans médaille, « À refaire » et pas de note. */
    readonly best: { readonly gradeOn20: number | null; readonly level: BadgeLevel | null } | null
    /** L'heure de reprise, en pause seulement. */
    readonly resumeAt: string | null
  } | null
  /** L'enseignant, pour un exercice publié : ses classes du niveau. */
  readonly targets: { readonly level: string; readonly classrooms: readonly ExerciseTarget[] } | null
}
