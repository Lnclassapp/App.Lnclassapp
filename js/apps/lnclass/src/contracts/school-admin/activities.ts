import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Moment } from "#i18n/index.ts"

export type ActivityClassroom = { publicId: string; name: string }
/** Null : un enseignant anonymisé, dit par sa seule fonction. */
export type ActivityTeacher = { gender: string; lastName: string } | null
export type ActivityEventModel = { at: Moment } & (
  | { kind: "assignment"; teacher: ActivityTeacher; exerciseTitle: string; classroom: ActivityClassroom }
  | { kind: "student_joined"; firstName: string; lastInitial: string; classroom: ActivityClassroom }
  | { kind: "teacher_joined"; teacher: ActivityTeacher }
)
/** « Activité récente » : du plus récent au plus ancien ; today : le jour du serveur, pour « Aujourd'hui » et « Hier ». */
export type ActivityModel = { today: CalendarDate; events: ActivityEventModel[] }
