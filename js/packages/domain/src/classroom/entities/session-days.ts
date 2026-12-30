import { addDays, type CalendarDate, weekday } from "../../shared/calendar-date.ts"

/** Jours de la semaine où un enseignant voit une classe ; donne l'échéance d'une assignation (ADR-0072). */
export class SessionDays {
  /** lundi … vendredi (Date#cwday) : les écoles ivoiriennes ne travaillent pas le samedi. */
  static readonly WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5]

  readonly weekdays: readonly number[]

  constructor({ weekdays }: { weekdays: readonly (number | string)[] | null }) {
    const days = [...new Set((weekdays ?? []).map(Number))].sort((a, b) => a - b)
    if (!days.every((day) => SessionDays.WEEKDAYS.includes(day))) throw new RangeError(`jour de séance hors de 1..5 : ${String(weekdays)}`)
    this.weekdays = Object.freeze(days)
  }

  get isNone(): boolean {
    return this.weekdays.length === 0
  }

  /** Le prochain jour de séance strictement après `date` (jamais le jour même), ou null sans jours. */
  nextAfter(date: CalendarDate): CalendarDate | null {
    // Dimanche vaut 0 ici et 7 en Ruby (cwday) : jamais un jour de séance.
    return [1, 2, 3, 4, 5, 6, 7].map((days) => addDays(date, days)).find((day) => this.weekdays.includes(weekday(day))) ?? null
  }
}
