import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"

export type SchoolHolidayRow = { publicId: string; label: string; startsOn: CalendarDate; endsOn: CalendarDate }

/** GET /teams/referential */
export type ReferentialModel = {
  drenasCount: number
  levels: { slug: string; name: string; seriesNames: string[] }[]
  seriesCount: number
  materialsCount: number
  /** Les classes d'un lycée public au plan des classes. */
  classroomPlanTotal: number
  illustrationsCount: number
  /** De la plus récente à la plus ancienne. */
  holidays: SchoolHolidayRow[]
  canManagePilot: boolean
}
