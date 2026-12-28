import dueDates from "#i18n/generated/shared/due_dates.ts"
import { l, scope } from "#i18n/index.ts"

const t = scope(dueDates, "due_dates")
const DAY = 86_400_000

/** Jours entre deux dates « AAAA-MM-JJ ». */
const daysUntil = (dueOn: string, today: string): number => Math.round((Date.parse(dueOn) - Date.parse(today)) / DAY)
/** `Time.zone.today` : l'application vit en UTC, comme la Côte d'Ivoire. */
export const today = (): string => new Date().toISOString().slice(0, 10)

export type DueTone = "warning" | "neutral"
/** Ce que `DueBadge` affiche ; null sans échéance ou travail rendu. */
export function dueBadge(
  dueOn: string | null,
  { on = today(), done = false } = {},
): { label: string; tone: DueTone; icon: "exclamation-circle" | "clock" } | null {
  if (dueOn === null || done) return null
  const days = daysUntil(dueOn, on)
  const label = dueLabel(days, dueOn)
  if (days < 0) return { label, tone: "warning", icon: "exclamation-circle" }
  return { label, tone: days <= 1 ? "warning" : "neutral", icon: "clock" }
}

export const dueForTeacher = (dueOn: string | null): string =>
  dueOn === null ? t(".teacher.none") : t(".teacher.due", { date: l(dueOn, "due_short") })

/** L'échéance en fin de phrase : un seul point, même après un mois abrégé. */
export function dueClosing(dueOn: string): string {
  const date = l(dueOn, "due_long")
  return date.endsWith(".") ? date : `${date}.`
}

export const dueText = (dueOn: string | null, on: string = today()): string | null =>
  dueOn === null ? null : dueLabel(daysUntil(dueOn, on), dueOn)

function dueLabel(days: number, dueOn: string): string {
  if (days === 0) return t(".badge.today")
  if (days === 1) return t(".badge.tomorrow")
  if (days >= 2 && days <= 7) return t(".badge.weekday", { day: l(dueOn, "due_weekday") })
  if (days > 0) return t(".badge.later", { date: l(dueOn, "due_short") })
  if (days === -1) return t(".badge.late_yesterday")
  return t(".badge.late", { date: l(dueOn, "due_long") })
}
