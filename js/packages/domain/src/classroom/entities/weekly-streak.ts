import { addDays, type CalendarDate, weekday } from "../../shared/calendar-date.ts"

/** La série de la semaine de l'élève : les jours (lundi à dimanche, à Abidjan) où il a terminé au moins un exercice. */
export class WeeklyStreak {
  static readonly GOAL = 5

  readonly days: number

  constructor({ days }: { days: number }) {
    this.days = days
  }

  /** daysWorked : les dates où une copie a été terminée, de n'importe quelle semaine. */
  static fromDays(daysWorked: readonly CalendarDate[], { today }: { today: CalendarDate }): WeeklyStreak {
    const monday = addDays(today, -((weekday(today) + 6) % 7))
    const sunday = addDays(monday, 6)
    return new WeeklyStreak({ days: [...new Set(daysWorked)].filter((day) => day >= monday && day <= sunday).length })
  }

  /** Zéro jour : le bloc entier est absent, jamais de segments vides. */
  get isVisible(): boolean {
    return this.days > 0
  }

  /** Les segments pleins, au plus cinq ; au-delà, le texte dit le vrai nombre. */
  get filled(): number {
    return Math.min(this.days, WeeklyStreak.GOAL)
  }
}
