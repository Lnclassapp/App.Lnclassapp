import { addDays, type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import { ActivityRules } from "./activity-rules.ts"
import { parseIsoDate } from "./iso-date.ts"

const PRESETS = ["today", "yesterday", "7d", "30d", "90d", "custom"] as const
export type ActivityPreset = (typeof PRESETS)[number]
const DEFAULT = "30d"
const PRESET_DAYS = { "7d": 7, "30d": 30, "90d": 90 } as const

type Limits = { today: CalendarDate; firstDay: CalendarDate | null }

/** La période de l'onglet « Activité » : lit des paramètres hostiles sans jamais échouer. */
export class ActivityPeriod {
  static readonly PRESETS = PRESETS
  static readonly DEFAULT = DEFAULT
  static readonly PRESET_DAYS = PRESET_DAYS

  readonly preset: ActivityPreset
  readonly from: CalendarDate
  readonly to: CalendarDate
  readonly clampedFrom: CalendarDate | null
  readonly #today: CalendarDate

  /** Tout ce qui n'est pas un texte lisible retombe sur 30 jours finissant aujourd'hui ; firstDay : premier jour agrégé. */
  static fromParams(input: {
    period: unknown
    from: unknown
    to: unknown
    today: CalendarDate
    firstDay?: CalendarDate | null
  }): ActivityPeriod {
    const { today } = input
    const limits = { today, firstDay: input.firstDay ?? null }
    const preset = PRESETS.find((known) => known === input.period) ?? DEFAULT
    if (preset !== "custom") return ActivityPeriod.#build(preset, ...ActivityPeriod.#presetRange(preset, today), limits)

    let start = parseIsoDate(input.from)
    let stop = parseIsoDate(input.to)
    if (!start || !stop) return ActivityPeriod.#build(DEFAULT, addDays(today, -29), today, limits)

    if (start > stop) [start, stop] = [stop, start]
    if (stop > today) stop = today
    if (start > stop) start = stop
    if (daysBetween(start, stop) + 1 > ActivityRules.MAX_RANGE_DAYS) start = addDays(stop, 1 - ActivityRules.MAX_RANGE_DAYS)
    return ActivityPeriod.#build(preset, start, stop, limits)
  }

  static #presetRange(preset: Exclude<ActivityPreset, "custom">, today: CalendarDate): [CalendarDate, CalendarDate] {
    if (preset === "today") return [today, today]
    if (preset === "yesterday") return [addDays(today, -1), addDays(today, -1)]
    return [addDays(today, 1 - PRESET_DAYS[preset]), today]
  }

  static #build(preset: ActivityPreset, from: CalendarDate, to: CalendarDate, { today, firstDay }: Limits): ActivityPeriod {
    const clampedFrom = firstDay !== null && from < firstDay && firstDay <= to ? firstDay : null
    return new ActivityPeriod({ preset, from: clampedFrom ?? from, to, today, clampedFrom })
  }

  constructor(fields: {
    preset: ActivityPreset
    from: CalendarDate
    to: CalendarDate
    today: CalendarDate
    clampedFrom?: CalendarDate | null
  }) {
    this.preset = fields.preset
    this.from = fields.from
    this.to = fields.to
    this.#today = fields.today
    this.clampedFrom = fields.clampedFrom ?? null
  }

  get isClamped(): boolean {
    return this.clampedFrom !== null
  }

  get includesToday(): boolean {
    return this.to === this.#today
  }

  get labelKey(): string {
    return `periods.${this.preset}`
  }

  /** Les jours de la période, du plus ancien au plus récent. */
  get days(): CalendarDate[] {
    return Array.from({ length: Math.max(daysBetween(this.from, this.to) + 1, 0) }, (_, index) => addDays(this.from, index))
  }
}
