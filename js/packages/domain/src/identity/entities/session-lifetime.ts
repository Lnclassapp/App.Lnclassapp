const HOUR = 3_600_000
/** Durées en millisecondes : 30 jours d'inactivité, 12 heures d'ancienneté pour l'équipe et la direction. */
const IDLE_TTL = 30 * 24 * HOUR
const ABSOLUTE_TTL: ReadonlyMap<string, number> = new Map([
  ["team", 12 * HOUR],
  ["school_admin", 12 * HOUR],
])
const TOUCH_EVERY = 5 * 60_000

export const SessionLifetime = {
  IDLE_TTL,
  ABSOLUTE_TTL,
  TOUCH_EVERY,

  isExpired({ role, createdAt, lastSeenAt, now }: { role: string; createdAt: Date; lastSeenAt: Date; now: Date }): boolean {
    if (now.getTime() >= lastSeenAt.getTime() + IDLE_TTL) return true
    const absolute = ABSOLUTE_TTL.get(role)
    return absolute !== undefined && now.getTime() >= createdAt.getTime() + absolute
  },

  isTouchDue: ({ lastSeenAt, now }: { lastSeenAt: Date; now: Date }): boolean => now.getTime() >= lastSeenAt.getTime() + TOUCH_EVERY,
}
