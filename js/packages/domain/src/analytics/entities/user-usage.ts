import type { CalendarDate } from "../../shared/calendar-date.ts"
import type { ActivityRole } from "./activity-rules.ts"
import type { InterviewState } from "./user-interview.ts"

/** Une ligne de l'onglet « Utilisateurs » : qui est la personne, où, depuis quand, combien elle s'est servie de l'app. */
export type UserUsage = {
  readonly publicId: string
  readonly userId: number
  readonly firstName: string | null
  readonly lastName: string | null
  readonly role: ActivityRole
  readonly contact: string | null
  readonly schoolName: string | null
  readonly classroomName: string | null
  readonly otherSchoolsCount: number
  readonly signedUpOn: CalendarDate
  readonly lastActiveOn: CalendarDate | null
  /** Vrai si le dernier jour actif est plus ancien que la fenêtre lue. */
  readonly lastActiveBeyondWindow: boolean
  readonly activeDays30: number
  /** null hors élève. */
  readonly exercisesCompleted: number | null
  /** null si le temps n'est pas mesuré. */
  readonly seconds7: number | null
  readonly seconds30: number | null
  readonly app: "android" | "pwa" | null
  readonly originSource: string | null
  readonly originCampaign: string | null
  readonly interviewState: InterviewState
}
