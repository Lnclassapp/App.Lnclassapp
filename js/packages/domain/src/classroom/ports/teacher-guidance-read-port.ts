import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { TeacherGettingStartedFacts } from "../entities/teacher-getting-started.ts"
import type { TeacherTodayGesture } from "../entities/teacher-today.ts"

export interface TeacherGuidanceReadPort {
  /** Les gestes du jour dans l'établissement courant, un par classe au plus, le plus urgent d'abord ; today : le jour d'Abidjan. */
  today(input: { teacherId: number; schoolId: number; today: CalendarDate }): Promise<readonly TeacherTodayGesture[]>
  /** Les faits des quatre étapes de démarrage dans l'établissement courant. */
  gettingStarted(input: { teacherId: number; schoolId: number; today: CalendarDate }): Promise<TeacherGettingStartedFacts>
}
