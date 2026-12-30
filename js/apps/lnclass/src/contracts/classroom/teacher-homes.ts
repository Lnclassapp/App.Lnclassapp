import type { TeacherGettingStartedStep } from "@lnclass/domain/classroom/entities/teacher-getting-started"
import type { TeacherTodayGesture } from "@lnclass/domain/classroom/entities/teacher-today"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { AnnouncementCarousel } from "../communication/inboxes.ts"

export type TeacherHomeClassroom = { publicId: string; name: string; levelName: string; students: number }
/** « 3ème », « Tle D » ; seriesSlug null pour une classe sans série. */
export type TeacherHomeLevel = { levelSlug: string; seriesSlug: string | null; label: string; shortLabel: string }
/** Un devoir de la semaine : pending et done comptent les present élèves de la classe. */
export type TeacherHomeAssignment = {
  publicId: string
  exerciseTitle: string
  classroomPublicId: string
  classroomName: string
  dueOn: CalendarDate | null
  pending: number
  done: number
  present: number
  materialName: string
  materialSlug: string
  materialCategory: string
}
export type PendingColleague = {
  publicId: string
  name: string
  materials: { name: string; category: string }[]
  requestedOn: CalendarDate
}

export type TeacherHomeModel = {
  /** Le jour du serveur : les retards se disent par rapport à lui. */
  on: CalendarDate
  /** Le sigle, sinon le nom de l'établissement courant. */
  schoolLabel: string
  materials: { name: string; slug: string }[]
  /** La plus en retard d'abord. */
  classrooms: TeacherHomeClassroom[]
  courseLevels: TeacherHomeLevel[]
  /** null : un premier devoir est donné, ou la lecture a échoué ; la liste ne s'affiche pas. */
  gettingStarted: { steps: readonly TeacherGettingStartedStep[]; firstClassroomPublicId: string | null } | null
  /** null : la lecture a échoué ; la section le dit, les autres s'affichent. */
  today: readonly TeacherTodayGesture[] | null
  history: TeacherHomeAssignment[]
  announcements: AnnouncementCarousel
  /** null : l'enseignant ne peut pas inviter. link : celui de l'établissement courant. */
  invite: { schoolName: string; link: string } | null
  pendingColleagues: { schoolName: string; requests: PendingColleague[] } | null
}
