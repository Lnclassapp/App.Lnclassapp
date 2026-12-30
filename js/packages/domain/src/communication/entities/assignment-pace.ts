import { ReminderHours } from "./reminder-hours.ts"

/** Notifications d'exercices par élève et par jour d'Abidjan, tous professeurs confondus. */
const DAILY_LIMIT = 3
/** Le temps que les professeurs d'une demi-journée se regroupent : trois envois tiennent alors dans une journée de classe. */
const MIN_GAP = 2 * 3_600_000
/** La nuit dure neuf heures : de 21 h à 6 h, hors des heures de rappel (ReminderHours). */
const NIGHT = 9 * 3_600_000

/**
 * La cadence des notifications d'exercices : la première part tout de suite, les suivantes attendent et partent groupées.
 * Le reste d'une journée pleine part à 6 h le lendemain : à minuit, il réveillerait l'élève. De même pour ce que l'écart retient
 * après un envoi du soir. Un premier exercice donné la nuit part tout de suite (ADR-0147).
 */
export const AssignmentPace = {
  isOpen({ now, today, yesterday, lastSentAt }: { now: Date; today: number; yesterday: number; lastSentAt: Date | null }): boolean {
    if (today >= DAILY_LIMIT) return false
    if (lastSentAt !== null && now.getTime() - lastSentAt.getTime() < MIN_GAP) return false
    if (!ReminderHours.isBeforeOpening(now)) return true
    return yesterday < DAILY_LIMIT && !isSameNight(lastSentAt, now)
  },
}

/** Un envoi déjà parti cette nuit : entre 21 h la veille et maintenant. */
const isSameNight = (lastSentAt: Date | null, now: Date): boolean =>
  lastSentAt !== null && now.getTime() - lastSentAt.getTime() < NIGHT && !ReminderHours.isOpen(lastSentAt)
