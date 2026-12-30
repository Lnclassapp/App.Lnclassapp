import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { Source } from "@lnclass/domain/analytics/entities/source"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import analytics from "#i18n/generated/analytics/shared.ts"
import cockpit from "#i18n/generated/teams/cockpit/shared.ts"
import { numberWithDelimiter, numberWithPrecision, roundHalfUp, scope, strftime } from "#i18n/index.ts"

const t = scope(cockpit, "teams.cockpit.shared")
const tSource = scope(analytics, "analytics.shared.sources")

/** Une espace ordinaire : c'est le caractère écrit dans Teams::CockpitHelper::NBSP. */
export const NBSP = " "
export const MINUS = "−"
export const DASH = "—"
/** Géométrie d'un graphique de barres : BAR_STEP par semaine sur BAR_AREA de haut. */
export const BAR_STEP = 24
export const BAR_WIDTH = 18
export const BAR_AREA = 80
export const MIN_BAR = 2

/** Une adresse et sa recherche, triée comme `to_query` ; une valeur null est omise. */
export function withQuery(path: string, params: Readonly<Record<string, string | null>>): string {
  const given = Object.entries(params).flatMap(([name, value]) => (value === null ? [] : [[name, value]]))
  const query = new URLSearchParams(given)
  query.sort()
  return given.length === 0 ? path : `${path}?${query}`
}

export const cockpitNumber = (value: number | null): string =>
  value === null ? DASH : numberWithDelimiter(Math.trunc(value), { delimiter: NBSP })

/** Le signe dit en texte : « + », « − » ou rien. */
export const signOf = (value: number): string => (value > 0 ? "+" : value < 0 ? MINUS : "")
/** La flèche qui double le signe. */
export const arrowOf = (value: number): string => (value > 0 ? "↑ " : value < 0 ? "↓ " : "")

/** « 10,0 » */
export const oneDecimal = (value: number): string => numberWithPrecision(value, { precision: 1, separator: "," })

/** « +10,0 % vs S-1 » ; « — » sans semaine de comparaison (jamais 0 %). */
export function cockpitDelta(current: number | null, previous: number | null): string {
  if (current === null || previous === null || previous === 0) return DASH
  const change = ((current - previous) * 100) / previous
  return t(".delta", { sign: signOf(change), value: oneDecimal(Math.abs(change)), nbsp: NBSP })
}

/** « 09/12/2026 00:00 » : l'heure à laquelle s'arrêtent les chiffres (cumul nocturne). */
export const cockpitStamp = (time: string | Date): string => strftime(new Date(time), "%d/%m/%Y %H:%M")

/** « Autre » hors de la liste fermée : jamais une clé lue dans un texte venu de la base. */
export function cockpitSourceLabel(source: unknown): string {
  return tSource(`.${Source.ALL.find((known) => known === source) ?? Source.UNKNOWN}`)
}

/** « 2 nov. » : jour et mois abrégé. */
export const dayLabel = (date: CalendarDate): string => `${Number(date.slice(8))} ${SchoolWeek.MONTHS[Number(date.slice(5, 7)) - 1]}`

/** Une semaine de la liste du sélecteur, avec les vacances déjà lues au serveur. */
export type CockpitWeek = { readonly monday: CalendarDate; readonly isHoliday: boolean }

/** « Semaine du 30 nov. », suivie de « · vacances » pour une semaine de vacances. */
export function cockpitWeekLabel({ monday, isHoliday }: CockpitWeek): string {
  const { label } = new SchoolWeek({ monday })
  return isHoliday ? t(".week_holiday", { label }) : label
}

type BarsInput = { series: readonly (number | null)[]; weeks: readonly CockpitWeek[]; selected: CalendarDate | null }

/** Une barre par semaine, la plus haute à BAR_AREA ; une valeur nulle ou absente garde MIN_BAR et reste visible. */
export function cockpitBars({ series, weeks, selected }: BarsInput) {
  const top = Math.max(0, ...series.map((value) => value ?? 0))
  return weeks.map(({ monday, isHoliday }, index) => {
    const value = series[index] ?? null
    const height = value !== null && value > 0 ? Math.max(roundHalfUp((value * BAR_AREA) / top), MIN_BAR) : MIN_BAR
    return {
      x: index * BAR_STEP + (BAR_STEP - BAR_WIDTH) / 2,
      y: BAR_AREA - height,
      width: BAR_WIDTH,
      height,
      value,
      isHoliday,
      isSelected: monday === selected,
      monday,
    }
  })
}

/** « 12 semaines, de 1 980 à 2 418 » : la série dite en clair, pour l'aria-label du graphique. */
export function cockpitBarsLabel(values: readonly (number | null)[], count: number): string {
  const measured = values.filter((value) => value !== null)
  const [first] = measured
  const last = measured.at(-1)
  if (first === undefined || last === undefined) return t(".no_data_short")
  return t(".bars_label", { count, first: cockpitNumber(first), last: cockpitNumber(last) })
}
