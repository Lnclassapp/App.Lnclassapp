/** Secondes : la copie d'un téléphone n'est jamais plus vieille que la durée de la session (SessionLifetime). */
const MAX_AGE = 30 * 24 * 3600

export const OfflineCopyWindow = {
  MAX_AGE,

  /**
   * [plancher, plafond]. Le plafond est la réception ; le plancher, le plus récent de l'émission du paquet et de réception −
   * 30 jours, sans jamais passer au-dessus du plafond.
   */
  bounds({ issuedAt, receivedAt }: { issuedAt: Date; receivedAt: Date }): [floor: Date, ceiling: Date] {
    const ceiling = receivedAt.getTime()
    return [new Date(Math.min(Math.max(issuedAt.getTime(), ceiling - MAX_AGE * 1000), ceiling)), receivedAt]
  },

  /** L'heure de l'appareil ramenée dans les bornes ; sans heure, la réception. */
  clamp({ time, issuedAt, receivedAt }: { time: Date | null; issuedAt: Date; receivedAt: Date }): Date {
    const [floor, ceiling] = OfflineCopyWindow.bounds({ issuedAt, receivedAt })
    if (time === null || time > ceiling) return ceiling

    return time < floor ? floor : time
  },
}
