import type { BadgeLevel } from "@lnclass/domain/assessment/entities/grading"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"
import type { ClassroomLinkModel } from "../classroom/classroom-links.ts"
import type { ClassroomGap } from "../classroom/classrooms.ts"
import type { AnnouncementCarousel } from "../communication/inboxes.ts"

/** Les médailles par palier ; un palier sans médaille est absent. */
export type MedalCountsModel = Partial<Record<BadgeLevel, number>>
/** done sur total ; total à 0 s'écrit « — ». */
export type RatioModel = { done: number; total: number }

export type GapModel = { unit: "weeks" | "months"; count: number } | { unit: "never"; count: null }
type NudgedTeacher = { publicId: string; firstName: string; name: string; material: string | null }
export type NudgeModel =
  | { kind: "inactive"; teacher: NudgedTeacher & { classroomsCount: number }; gap: GapModel }
  | { kind: "without_classroom"; teacher: NudgedTeacher }
export type AdoptionModel = { total: number; adopted: number; nudges: NudgeModel[] }

export type FiguresModel = {
  classrooms: number
  studentsWorked: RatioModel
  /** L'écart, en élèves, avec les 7 jours d'avant ; null sans comparaison possible. */
  workedChange: number | null
  submitted: RatioModel
}
export type HomeLevelModel = { slug: string; name: string; submitted: number; expected: number; weakest: boolean }
/** lead : la classe où mène le lien de l'alerte ; null quand aucune classe n'est en cause. */
export type AlertModel = {
  kind: "inactive" | "without_teacher" | "without_students" | "idle_classrooms"
  names: string[]
  others: number
  count: number
  lead: { publicId: string; levelSlug: string } | null
}
export type DirectionHomeModel = {
  schoolName: string
  from: CalendarDate
  to: CalendarDate
  adoption: AdoptionModel
  figures: FiguresModel
  levels: HomeLevelModel[]
  alerts: AlertModel[]
}
export type ArrivalModel = { name: string; joinedVia: string; joinedOn: CalendarDate }

/** L'accueil de la direction ; home null : la lecture des chiffres a échoué, le reste de la page est là. */
export type DirectionClassroomsModel = { home: DirectionHomeModel | null; arrivals: ArrivalModel[]; announcements: AnnouncementCarousel }

export type DirectionStudentModel = {
  publicId: string
  displayName: string
  newcomer: boolean
  joinedVia: string
  submittedCount: number
  medals: MedalCountsModel
}
/** La page d'une classe. students : ceux que la recherche garde ; studentsCount : toute la classe. */
export type DirectionClassroomModel = {
  publicId: string
  name: string
  levelName: string
  levelSlug: string
  studentsCount: number
  assignmentsCount: number
  submittedCount: number
  medals: MedalCountsModel
  newStudentsCount: number
  link: ClassroomLinkModel
  gaps: ClassroomGap[]
  search: string
  students: DirectionStudentModel[]
}
export const DirectionClassroomQueryParams = z.object({ q: z.string().default("") })
