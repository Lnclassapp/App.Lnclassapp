const ALL = ["core", "push", "improve", "too_early"] as const
export type FeatureVerdict = (typeof ALL)[number]

/** Adoption (% des actifs du segment) à partir de laquelle une fonctionnalité est installée. */
const CORE_ADOPTION = 40
/** Rétention S+4 (% de la cohorte revenus quatre semaines plus tard) à partir de laquelle ceux qui l'essaient reviennent. */
const RETENTION_FLOOR = 30
/** Actifs du segment en dessous desquels aucun verdict n'est sérieux. */
const MIN_BASE = 30

/** Cœur, Pousser, Améliorer, Trop tôt : une règle écrite, jamais à l'œil. */
export const FeatureVerdict = {
  ALL,
  CORE_ADOPTION,
  RETENTION_FLOOR,
  MIN_BASE,

  /** adoption et retention : pourcentages ou null. Rend null sans adoption mesurée. */
  call(input: { adoption: number | null; retention: number | null; base: number | null }): FeatureVerdict | null {
    const { adoption, retention, base } = input
    if (adoption === null || base === null) return null
    if (base < MIN_BASE || retention === null) return "too_early"
    if (retention < RETENTION_FLOOR) return "improve"
    return adoption >= CORE_ADOPTION ? "core" : "push"
  },
}
