import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"

export type FollowUpMedal = "bronze" | "silver" | "gold" | "diamond"
/** « none » : fait, sans médaille gagnée (« À refaire »). */
export type FollowUpBadge = "none" | FollowUpMedal
export type FollowUpFilter = "pending" | "done" | FollowUpMedal

/** done : null pour un élève qui n'a pas encore fait l'exercice ; gradeOn20 : sa meilleure note, null sans médaille gagnée ; packDeliveredAt : le corrigé hors connexion reçu avant sa copie. */
export type FollowUpStudent = {
  publicId: string
  displayName: string
  done: { gradeOn20: number | null; badge: FollowUpBadge; doneOn: CalendarDate; packDeliveredAt: string | null } | null
}

/** content : le texte de l'énoncé sans balise HTML ; ses formules et son gras restent à sheetText. */
export type WeakestQuestion = { number: number; content: string; correct: number; answered: number }

/** correct et explanation : lus après RevealAnswersPolicy seulement, jamais pour un élève. */
export type RemediationQuestion = {
  kindName: string | null
  content: string
  explanation: string | null
  numericTolerance: number | null
  answers: { content: string; correct: boolean | null; matchContent: string | null }[]
}
export type RemediationModel = {
  exerciseTitle: string
  /** Les questions du devoir à reprendre, deux au plus. */
  targets: number[]
  essentialName: string
  gapCount: number
  present: number
  pitfall: string
  questions: RemediationQuestion[]
}

/** category : la dominante de la classe, null tant que la lecture n'est pas lisible ; elle choisit le prochain geste. */
export type FollowUpComprehension = {
  done: number
  present: number
  category: "struggling" | "fragile" | "acquired" | null
  readable: boolean
  badgeCounts: Record<FollowUpBadge, number>
  trendCounts: { decline: number }
  weakestQuestion: number | null
}

export type AssignmentFollowUpModel = {
  classroomPublicId: string
  classroomName: string
  assignmentPublicId: string
  exercisePublicId: string
  exerciseTitle: string
  materialShortname: string
  questionCount: number
  dueOn: CalendarDate | null
  assignedOn: CalendarDate
  isOverdue: boolean
  /** « Relancer sur WhatsApp » : l'enseignant seul, et s'il reste des élèves. */
  canRemind: boolean
  comprehension: FollowUpComprehension
  /** De la moins à la plus réussie ; sans tentative, une question n'y est pas. */
  weakestQuestions: WeakestQuestion[]
  remediation: RemediationModel | null
  filter: FollowUpFilter
  pendingCount: number
  /** Ceux du filtre seulement. */
  students: FollowUpStudent[]
}
