import type { CalendarDate } from "../../shared/calendar-date.ts"

/** Écriture du temps passé. */
export interface PresencePort {
  /** true si 60 s ont été ajoutées, false sinon (moins de 50 s depuis le battement précédent, ou plafond de 86 400 s atteint). */
  addBeat(input: { userId: number; day: CalendarDate; at: Date }): Promise<boolean>
}
