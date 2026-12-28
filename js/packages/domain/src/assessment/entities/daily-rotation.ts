import { type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"

const EPOCH: CalendarDate = "2026-01-01"

export const DailyRotation = {
  EPOCH,

  /**
   * La matière du jour tourne d'un cran par jour et saute celles sans candidat (ADR-0089 §4.1). day : date d'Abidjan ;
   * subjects : slugs ordonnés (materials.position) ; null quand aucune matière n'a de candidat.
   */
  subjectFor(input: { day: CalendarDate; subjects: readonly string[]; withCandidates: Iterable<string> }): string | null {
    const { subjects } = input
    const candidates = new Set(input.withCandidates)
    // Le modulo de Ruby est toujours positif : un jour d'avant l'époque tombe aussi dans la liste.
    const start = ((daysBetween(EPOCH, input.day) % subjects.length) + subjects.length) % subjects.length
    return [...subjects.slice(start), ...subjects.slice(0, start)].find((slug) => candidates.has(slug)) ?? null
  },
}
