// Mêmes bornes que Entities::Assessment::OfflineCopyWindow (menace R4) : [émission du paquet, réception], 30 jours au plus.
export const DAY_MS = 24 * 3600 * 1000
export const MAX_AGE_MS = 30 * DAY_MS

export function clampTime(time: Date, issuedAt: Date, receivedAt: Date): Date {
  const ceiling = receivedAt.getTime()
  const floor = Math.min(Math.max(issuedAt.getTime(), ceiling - MAX_AGE_MS), ceiling)
  return new Date(Math.min(Math.max(time.getTime(), floor), ceiling))
}
