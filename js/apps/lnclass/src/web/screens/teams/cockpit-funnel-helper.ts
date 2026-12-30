import type { StudentStepModel } from "#contracts/teams/cockpit/funnels.ts"
import funnel from "#i18n/generated/teams/cockpit/funnel.ts"
import { roundHalfUp, scope } from "#i18n/index.ts"
import { DASH, NBSP } from "./cockpit-helper.ts"

const t = scope(funnel, "teams.cockpit.funnels.show")

// Chaînes entières : Tailwind ne compile que les classes qu'il lit dans les sources. Paliers de 5 %, de 0 à 100.
const BAR_WIDTHS =
  "w-0 w-1/20 w-1/10 w-3/20 w-1/5 w-1/4 w-3/10 w-7/20 w-2/5 w-9/20 w-1/2 w-11/20 w-3/5 w-13/20 w-7/10 w-3/4 w-4/5 w-17/20 w-9/10 w-19/20 w-full".split(
    " ",
  )
const STEP = 5

/** `share` : 0 à 100 ; une valeur mesurée et non nulle garde au moins un palier pour rester visible. */
export function funnelBarWidth(share: number | null): string {
  const step = share === null || share <= 0 ? 0 : Math.max(roundHalfUp(share / STEP), 1)
  return BAR_WIDTHS[Math.min(step, BAR_WIDTHS.length - 1)] ?? "w-0"
}

/** 66,7 → « 67 % » ; « — » sans mesure. */
export const funnelPercent = (value: number | null): string => (value === null ? DASH : `${roundHalfUp(value)}${NBSP}%`)

/** « 4 j » ; « — » sans médiane. */
export const funnelDays = (days: number | null): string => (days === null ? DASH : t(".days", { count: days }))

/** share : part de la première marche mesurée ; conversion : part de la marche précédente ; null sans mesure. */
export function funnelStudentRows(steps: readonly StudentStepModel[]) {
  const top = steps.find(({ count }) => count !== null && count > 0)?.count
  return steps.map(({ step, count }, index) => {
    const previous = steps[index - 1]?.count
    return {
      step,
      count,
      share: count !== null && top ? (count * 100) / top : null,
      conversion: count !== null && previous ? (count * 100) / previous : null,
    }
  })
}
