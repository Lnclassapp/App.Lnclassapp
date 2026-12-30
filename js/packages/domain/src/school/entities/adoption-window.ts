import { addDays, type CalendarDate } from "../../shared/calendar-date.ts"

/** from, to : jours inclus. */
export class AdoptionWindowSpan {
  readonly from: CalendarDate
  readonly to: CalendarDate

  constructor({ from, to }: { from: CalendarDate; to: CalendarDate }) {
    this.from = from
    this.to = to
  }

  cover(day: CalendarDate): boolean {
    return this.from <= day && day <= this.to
  }
}

/** Fenêtre de lecture de l'accueil de la direction, et celle d'avant pour la variation. */
export type AdoptionWindow = { readonly current: AdoptionWindowSpan; readonly previous: AdoptionWindowSpan }

const DAYS = 7

export const AdoptionWindow = {
  DAYS,
  /** today : le dernier jour de la fenêtre. */
  ending(today: CalendarDate): AdoptionWindow {
    const from = addDays(today, 1 - DAYS)
    return {
      current: new AdoptionWindowSpan({ from, to: today }),
      previous: new AdoptionWindowSpan({ from: addDays(from, -DAYS), to: addDays(from, -1) }),
    }
  },
}
