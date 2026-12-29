import type { AppreciationLevel } from "@lnclass/domain/assessment/entities/appreciation"
import type { Trend } from "@lnclass/domain/assessment/entities/comprehension"
import type { GapOutcomeKind } from "@lnclass/domain/assessment/entities/gap-outcome"
import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import type { QuestionKind } from "#contracts/assessment/exercise-sessions.ts"
import type { PushInvitationModel } from "#contracts/communication/push-subscriptions.ts"

/** compare : une réponse que la machine ne corrige pas, ni juste ni fausse. */
export type ReviewVerdict = "correct" | "wrong" | "unanswered" | "compare"

/** Une question corrigée ; elle est son numéro. Sans RevealCorrectionPolicy, solution, tolerance, criteria et blanks.solutions sont vides. */
export type ReviewQuestionModel = {
  readonly number: number
  readonly kind: QuestionKind
  readonly content: string
  readonly verdict: ReviewVerdict
  /** L'indice a été ouvert. */
  readonly isHinted: boolean
  readonly explanation: string | null
  readonly responseText: string | null
  /** Les propositions d'un choix, ou les étapes dans l'ordre de l'élève ; correct : null sans la correction. */
  readonly answers: readonly { readonly content: string; readonly selected: boolean; readonly correct: boolean | null }[]
  readonly pairs: readonly { readonly left: string; readonly right: string | null }[]
  readonly solution: readonly string[]
  readonly tolerance: number | null
  readonly unit: string | null
  readonly criteria: readonly string[]
  /** Plusieurs cases : la réponse et le verdict de chacune ; null pour une seule. */
  readonly blanks: {
    readonly responses: readonly string[]
    readonly results: readonly boolean[]
    readonly solutions: readonly (readonly string[])[]
    readonly earned: number
    readonly total: number
  } | null
}

export type ProgressModel = {
  readonly trend: Trend | null
  /** Les notes sur 20 des copies qui en ont une (UDR-0207) ; null, aucune. */
  readonly firstGrade: number | null
  readonly bestGrade: number | null
  /** null : cette copie est « À refaire », sans note. */
  readonly currentGrade: number | null
  readonly currentMedal: BadgeLevel | null
  /** Cette copie donne la toute première médaille. */
  readonly medalDebut: boolean
}

/** Ce que lit l'élève propriétaire de la copie, et lui seul. */
export type OwnerResult = {
  /** Le ton de la phrase d'encouragement ; success, dès « 14/20 » affiché, lance aussi les confettis. */
  readonly cheer: "success" | "error"
  readonly progress: ProgressModel | null
  /** L'effet de cette copie sur la fiche de l'élève. */
  readonly gapOutcome: GapOutcomeKind | null
  /** L'exercice de la fiche à refaire, tant qu'elle est à revoir. */
  readonly proposedExercise: string | null
  /** L'heure de reprise, en pause seulement. */
  readonly resumeAt: string | null
  readonly returnTo: "sheet" | "class" | null
  /** L'ancre de la feuille d'où il vient ; isFound : elle existe et porte l'exercice ; next : le suivant non fait. */
  readonly sheet: { readonly anchor: string; readonly isFound: boolean; readonly next: string | null } | null
  readonly invitation: PushInvitationModel | null
}

/** Ce que lisent l'enseignant de l'élève et l'équipe. */
export type ReaderResult = {
  readonly studentName: string
  readonly correctCount: number
  readonly questionCount: number
  /** Les points corrigés automatiquement, seulement quand l'exercice n'est pas tout à 1 point. */
  readonly points: { readonly earned: number; readonly graded: number } | null
  /** Rendue hors ligne, reçue plus tard. */
  readonly received: { readonly completedAt: string; readonly receivedAt: string } | null
  /** La remise du corrigé hors ligne que cette copie d'un devoir a suivie. */
  readonly packDeliveredAt: string | null
}

/** GET /sessions/:public_id/result */
export type SessionResultModel = {
  readonly sessionPublicId: string
  readonly exercise: { readonly publicId: string; readonly title: string }
  readonly statementBlocks: readonly unknown[]
  readonly courseSlug: string
  /** null : un exercice de toute la leçon. */
  readonly essential: { readonly slug: string; readonly name: string } | null
  /** La note sur 20 de cette copie ; null sans médaille (« À refaire ») ou sans question corrigée automatiquement. */
  readonly gradeOn20: number | null
  /** La médaille de cette copie, jamais celle que l'élève détient. */
  readonly badgeLevel: BadgeLevel | null
  readonly earnedNow: boolean
  readonly appreciation: AppreciationLevel
  /** Les numéros des questions à revoir. */
  readonly weakNumbers: readonly number[]
  /** Les points à comparer au corrigé ; 0 : aucun. */
  readonly manualPoints: number
  /** Un sans-faute ne se refait pas. */
  readonly isPerfect: boolean
  readonly canRestart: boolean
  readonly isRevealed: boolean
  readonly review: readonly ReviewQuestionModel[]
  /** L'un des deux : le propriétaire, ou qui le lit. */
  readonly owner: OwnerResult | null
  readonly reader: ReaderResult | null
}
