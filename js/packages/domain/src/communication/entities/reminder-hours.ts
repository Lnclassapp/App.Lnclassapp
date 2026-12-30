/** Les heures où un rappel peut partir : [6 h, 21 h), tous les jours. Abidjan est à UTC+0 toute l'année. */
export const ReminderHours = {
  isOpen: (time: Date): boolean => !ReminderHours.isBeforeOpening(time) && time.getUTCHours() < 21,
  isBeforeOpening: (time: Date): boolean => time.getUTCHours() < 6,
}
