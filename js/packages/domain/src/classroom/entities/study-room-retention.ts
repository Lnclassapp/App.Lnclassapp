import { SchoolYear } from "./school-year.ts"

/** Les copies et les sujets figés se gardent jusqu'à la fin de l'année scolaire (septembre → août) de la séance (ADR-0153). */
export const StudyRoomRetention = {
  /** Le 1er septembre de l'année scolaire en cours : ce qui s'est terminé avant n'est plus conservé. */
  cutoff(now: Date): Date {
    const year = now.getUTCMonth() + 1 >= SchoolYear.START_MONTH ? now.getUTCFullYear() : now.getUTCFullYear() - 1
    return new Date(Date.UTC(year, SchoolYear.START_MONTH - 1, 1))
  },

  isExpired: (endsAt: Date, now: Date): boolean => endsAt < StudyRoomRetention.cutoff(now),
}
