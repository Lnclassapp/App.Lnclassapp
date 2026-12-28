export type LeverUnit = "percent" | "points"
export type Lever = { key: string; current: number | null; previous: number | null; unit?: LeverUnit }

/** change : pourcentage signé ; points : écart signé en points, null pour un compte. */
export type LeverMove = {
  readonly key: string
  readonly change: number
  readonly direction: "up" | "down"
  readonly unit: LeverUnit
  readonly points: number | null
}

const THRESHOLD = 10
const LIMIT = 3
/** Un taux qui bouge de moins d'un demi-point se lirait « 0 pts » : ce n'est pas une ligne. */
const MIN_POINTS = 0.5

/** « Ce qui a bougé » : le seuil de ±10 % contre S-1 est relatif, pour un taux comme pour un compte ; seule la façon de le dire change. */
export const LeverMovement = {
  THRESHOLD,
  LIMIT,
  MIN_POINTS,

  /** Les mouvements, du plus ample au moins ample, trois au plus. */
  top: (levers: readonly Lever[]): LeverMove[] =>
    levers
      .flatMap((lever) => LeverMovement.movement(lever) ?? [])
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
      .slice(0, LIMIT),

  movement({ key, current, previous, unit = "percent" }: Lever): LeverMove | null {
    if (current === null || previous === null || previous <= 0) return null
    const change = ((current - previous) * 100) / previous
    if (Math.abs(change) <= THRESHOLD) return null
    const points = unit === "points" ? current - previous : null
    if (points !== null && Math.abs(points) < MIN_POINTS) return null
    return { key, change, direction: change > 0 ? "up" : "down", unit, points }
  },
}
