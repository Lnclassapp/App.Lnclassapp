import { SchoolYear } from "../../classroom/entities/school-year.ts"
import { addDays, type CalendarDate } from "../../shared/calendar-date.ts"

export type ReportingPeriodKey = "7d" | "30d" | "year"

/** Période du pilotage : des jours entiers jusqu'à aujourd'hui inclus, ou l'année scolaire (ADR-0062). */
export class ReportingPeriod {
  static readonly DAYS = { "7d": 7, "30d": 30 } as const
  static readonly KEYS: readonly ReportingPeriodKey[] = ["7d", "30d", "year"]
  static readonly DEFAULT = "7d"

  readonly key: ReportingPeriodKey
  readonly since: CalendarDate

  constructor({ key, since }: { key: ReportingPeriodKey; since: CalendarDate }) {
    this.key = key
    this.since = since
  }

  /** Une clé absente ou inconnue (paramètre d'URL) vaut la période par défaut. */
  static parse(raw: unknown, { today }: { today: CalendarDate }): ReportingPeriod {
    const key = ReportingPeriod.KEYS.find((known) => known === raw) ?? ReportingPeriod.DEFAULT
    const since = key === "year" ? ReportingPeriod.schoolYearStart(today) : addDays(today, 1 - ReportingPeriod.DAYS[key])
    return new ReportingPeriod({ key, since })
  }

  static schoolYearStart(today: CalendarDate): CalendarDate {
    return `${SchoolYear.current(today).slice(0, 4)}-${String(SchoolYear.START_MONTH).padStart(2, "0")}-01`
  }

  get isDefault(): boolean {
    return this.key === ReportingPeriod.DEFAULT
  }
}
