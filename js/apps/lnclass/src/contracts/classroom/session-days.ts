import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

export type EditSessionDaysModel = {
  classroomPublicId: string
  classroomName: string
  /** 1 = lundi … 5 = vendredi. */
  weekdays: number[]
  today: CalendarDate
}

export const SessionDaysBody = z.object({ weekdays: z.array(z.string()) })
