import type { ActivityPreset } from "@lnclass/domain/analytics/entities/activity-period"
import type { ActivityRole } from "@lnclass/domain/analytics/entities/activity-rules"
import type { ActivityPopulation, DayActives, DayCounts, SchoolOption } from "@lnclass/domain/analytics/ports/activity-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

const text = z.string().optional()
/** Les paramètres de l'écran, reportés tels quels dans ses liens ; `week` et `all_days` n'en sont pas. */
const CARRIED = { period: text, from: text, to: text, role: text, school: text, population: text, cohort_from: text, cohort_to: text }
export const ActivityQuery = z.object({ ...CARRIED, week: text, all_days: text })
export type ActivityQueryKey = keyof typeof CARRIED
export const ACTIVITY_QUERY_KEYS = Object.keys(CARRIED) as ActivityQueryKey[]

export type DayRange = { from: CalendarDate; to: CalendarDate }
export type ActivityPeriodModel = DayRange & {
  preset: ActivityPreset
  /** Le premier jour mesuré, quand il raccourcit la période demandée. */
  clampedFrom: CalendarDate | null
}
export type ActivityFrameModel = {
  firstDay: CalendarDate | null
  rolledThrough: CalendarDate | null
  schools: readonly SchoolOption[]
  /** L'identifiant public demandé, s'il est connu. */
  school: string | null
}
/** yesterday, lastWeek : null si le jour n'est pas agrégé, jamais 0. */
export type ActivityTileModel = { key: keyof DayCounts; value: number; yesterday: number | null; lastWeek: number | null }
export type ActivityTodayModel = { hour: number; tiles: readonly ActivityTileModel[] }
export type ActivityActivesModel = {
  series: readonly DayActives[]
  liveDau: number | null
  dauAverage: number | null
  wau: number | null
  mau: number | null
  ratio: number | null
  lastDay: CalendarDate | null
}
export type ActivityRetentionModel = {
  population: ActivityPopulation
  size: number
  /** De J1 à J30 ; null pour un jour que la cohorte n'a pas atteint. */
  rates: (number | null)[]
}

/** Chaque bloc se lit seul : un bloc en échec vaut null (500) et dit son erreur, les autres s'affichent. */
export type ActivityModel = {
  askedWeek: string | null
  now: string
  query: Partial<Record<ActivityQueryKey, string>>
  role: ActivityRole | "all"
  allDays: boolean
  period: ActivityPeriodModel
  cohort: DayRange
  failed: boolean
  frame: ActivityFrameModel | null
  today: ActivityTodayModel | null
  actives: ActivityActivesModel | null
  retention: ActivityRetentionModel | null
}
