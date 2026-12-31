/** Les heures choisies par le porteur (2026-12-30) : trois rappels par jour au plus. */
const HOURS = [10, 14, 19] as const
export type TeacherReminderSlot = { readonly hour: number; readonly endsAt: Date }

/** Les créneaux du rappel à l'enseignant. Abidjan est à UTC+0 toute l'année. */
export const TeacherReminder = {
  HOURS,
  /** Le créneau ouvert : l'heure entière, pour qu'un passage en retard le rattrape ; null en dehors. */
  slotAt(now: Date): TeacherReminderSlot | null {
    const hour = HOURS.find((it) => it === now.getUTCHours())
    if (hour === undefined) return null
    return { hour, endsAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour + 1)) }
  },
}
