import type { AnnouncementCarousel } from "#contracts/communication/inboxes.ts"

/** answeredCount : les réponses de la copie à reprendre, 0 sans copie. dueOn : « AAAA-MM-JJ ». */
export type HomeExercise = {
  publicId: string
  title: string
  materialName: string
  startedSessionPublicId: string | null
  dueOn: string | null
  questionCount: number
  answeredCount: number
}
/**
 * La carte « Ton prochain exercice ». exercise et assigner (null si anonymisé) : le devoir et qui l'a donné ; recommended : l'exercice
 * conseillé, null s'il n'en reste aucun ; state failed : sa lecture a échoué, le reste de la page s'affiche.
 */
export type HomeNextStep = {
  state: "late" | "due" | "review" | "all_done" | "unassigned" | "failed"
  exercise: HomeExercise | null
  assigner: { gender: string | null; lastName: string } | null
  otherLateCount: number
  recommended: HomeExercise | null
  review: { essentialName: string; essentialSlug: string; courseSlug: string; materialName: string } | null
  doneCount: number
  totalCount: number
}
/** late : un exercice de la matière est en retard. */
export type HomeSubject = { slug: string; name: string; late: boolean }
export type HomeToDo = { publicId: string; title: string; materialName: string; dueOn: string | null }

export type StudentHome = {
  classroomName: string
  schoolName: string
  /** Le sigle de l'établissement, sinon son nom. */
  schoolLabel: string
  /** Les jours travaillés de la semaine. */
  daysWorked: number
  /** L'élève a déjà réussi un exercice. */
  activated: boolean
  nextStep: HomeNextStep
  /** Les autres devoirs pas encore faits, par échéance. */
  toDo: HomeToDo[]
  /** Pour inviter son enseignant ; null si la classe en a un. */
  teacherSignupUrl: string | null
}
export type StudentWithoutClassroom = {
  /** Il a un historique à lire. */
  archived: boolean
  /** « Tu ne fais plus partie de cette classe » : dit une seule fois par retrait. */
  removed: string | null
}

/** GET /students. today : la date du serveur, d'où partent les échéances ; subjects : huit au plus. */
export type StudentHomeModel = {
  today: string
  access: { status: "beta" | "free" | "subscribed" | "blocked"; daysLeft: number | null }
  announcements: AnnouncementCarousel
  subjects: HomeSubject[]
} & ({ home: StudentHome; withoutClassroom: null } | { home: null; withoutClassroom: StudentWithoutClassroom })

/** Une copie touchée. day : le jour de sa dernière activité ; canRedo : terminée, et pas en pause de « Recommencer ». */
export type HomeHistoryRow = {
  publicId: string
  exercisePublicId: string
  exerciseTitle: string
  materialName: string
  materialSlug: string
  scorePercent: number | null
  medal: "bronze" | "silver" | "gold" | "diamond" | null
  day: string
  inProgress: boolean
  answeredCount: number
  questionCount: number
  canRedo: boolean
}
/** GET /students/recent-activity, lu après la page. moreCount : les copies terminées au-delà des lignes montrées. */
export type HomeHistoryModel = { today: string; sessions: HomeHistoryRow[]; moreCount: number }
