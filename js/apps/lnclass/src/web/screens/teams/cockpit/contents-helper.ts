import { ContentRules } from "@lnclass/domain/analytics/entities/content-rules"
import type { ContentCoverage, WeakExercise } from "@lnclass/domain/analytics/ports/content-stats-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ContentsModel } from "#contracts/teams/cockpit/contents.ts"
import contents from "#i18n/generated/teams/cockpit/contents.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { arrowOf, DASH, dayLabel, NBSP, signOf } from "../cockpit-helper.ts"

const t = scope(contents, "teams.cockpit.contents.show")

type Rates = Pick<WeakExercise, "correctRate" | "abandonmentRate">

/** « 14 % » ; « — » sans donnée (jamais 0 %). */
export const contentsPercent = (rate: number | null): string => (rate === null ? DASH : `${roundHalfUp(rate)}${NBSP}%`)

/** « ↑ +2 pts vs 30 j précédents » ; « — » sans l'une des deux périodes. */
export function contentsPointsDelta(current: number | null, previous: number | null): string {
  if (current === null || previous === null) return DASH
  const points = roundHalfUp(current - previous)
  const value = Math.abs(points)
  return t(".points", { count: value, value, sign: signOf(points), arrow: arrowOf(points) })
}

export const contentsPeriodLabel = (from: CalendarDate, to: CalendarDate): string =>
  t(".period", { from: dayLabel(from), to: dayLabel(to) })

/** La mesure en défaut, en texte court et en phrase ; les bonnes réponses d'abord quand les deux le sont. */
export function contentsBadge({ correctRate, abandonmentRate }: Rates) {
  if (ContentRules.isLowCorrectRate(correctRate)) {
    const rate = contentsPercent(correctRate)
    return { text: rate, label: t(".weak.badge_correct", { rate }), className: "bg-tint-pink text-ink" }
  }
  const rate = contentsPercent(abandonmentRate)
  return { text: rate, label: t(".weak.badge_abandonment", { rate }), className: "bg-tint-yellow text-ink" }
}

/** Les phrases sous le titre : chaque mesure en défaut, puis les séances perdues. */
export function contentsDetails(row: Rates & Pick<WeakExercise, "sessions" | "lostSessions">): string {
  const { correctRate, abandonmentRate, sessions: count } = row
  return [
    ContentRules.isLowCorrectRate(correctRate) && t(".weak.correct", { rate: contentsPercent(correctRate), count }),
    ContentRules.isHighAbandonmentRate(abandonmentRate) && t(".weak.abandonment", { rate: contentsPercent(abandonmentRate), count }),
    t(".weak.lost", { count: row.lostSessions }),
  ]
    .filter(Boolean)
    .join(" · ")
}

/** Niveaux et matières qui ont au moins une leçon publiée, dans l'ordre du programme. */
export function contentsCoverageTable(coverage: ContentsModel["coverage"], labels: ContentsModel["labels"]) {
  const materials = labels.materials.filter(({ slug }) => coverage.some((entry) => entry.material === slug))
  const levels = labels.levels.filter(({ slug }) => coverage.some((entry) => entry.level === slug))
  const cell = (level: string, material: string) =>
    contentsCoverageCell(coverage.find((entry) => entry.level === level && entry.material === material))
  return {
    materials: materials.map(({ name }) => name),
    rows: levels.map(({ slug, name }) => ({ level: name, cells: materials.map((material) => cell(slug, material.slug)) })),
  }
}

/** « 5 / 9 » ; « — » quand la matière est absente du niveau. */
const contentsCoverageCell = (entry: ContentCoverage | undefined): string =>
  entry ? t(".coverage.cell", { done: entry.done, published: entry.published }) : DASH
