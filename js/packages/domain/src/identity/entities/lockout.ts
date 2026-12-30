export type LockoutDelay = "until_recovery"

const UNTIL_RECOVERY: LockoutDelay = "until_recovery"
const TIERS: ReadonlyMap<number, LockoutDelay> = new Map([[5, UNTIL_RECOVERY]])

export const Lockout = {
  UNTIL_RECOVERY,
  TIERS,

  /**
   * null si la tentative est permise ; sinon « until_recovery ». Le verrou ne tombe qu'à la récupération assistée :
   * l'heure du dernier échec n'y change rien (paramètres gardés pour les appelants).
   */
  retryAfter({ failures }: { failures: number; lastFailedAt?: Date | null; now?: Date | null }): LockoutDelay | null {
    return [...TIERS].find(([threshold]) => failures >= threshold)?.[1] ?? null
  },

  /** Vrai quand ce nombre d'échecs vient de franchir un palier (audit « login.locked »). */
  isTierReached: (failures: number): boolean => TIERS.has(failures),
}
