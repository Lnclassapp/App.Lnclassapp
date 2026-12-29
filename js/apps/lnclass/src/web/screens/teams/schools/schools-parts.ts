import type { SchoolFiltersModel } from "#contracts/teams/schools.ts"
import { l, type Moment, toDate } from "#i18n/index.ts"
import type { BadgeTone } from "#web/components/badge.tsx"

export const SCHOOLS_PATH = "/teams/schools"
export const IMPORT_PATH = "/teams/imports/new?kind=schools"
export const BACK_TO_SCHOOLS =
  "mb-4 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"

const TONES: Readonly<Record<string, BadgeTone>> = { active: "success", draft: "warning" }
export const schoolStatusTone = (status: string): BadgeTone => TONES[status] ?? "neutral"

/** Les filtres remplis, par nom. */
export const filled = (filters: SchoolFiltersModel): [string, string][] =>
  Object.entries(filters).filter(([, value]) => value.trim() !== "")

/** « 16 octobre 2026 », « 1er octobre 2026 ». */
export function longDay(moment: Moment): string {
  const date = toDate(moment)
  return date.getUTCDate() === 1 ? `1er ${l(date, "%B %Y")}` : l(date.toISOString().slice(0, 10), "long")
}
