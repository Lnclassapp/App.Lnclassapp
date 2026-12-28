export type AdoptionBottleneck =
  "teachers" | "awareness" | "no_open_class" | "no_class_ticked" | "code_not_shared" | "code_ignored" | "none"

/** Les compteurs de l'entonnoir d'acquisition des classes. */
export type AdoptionCounters = {
  readonly e1: number
  readonly blocked: number
  readonly e2: number
  readonly e3: number
  readonly e4: number
  readonly emptyWithAssignment: number
  readonly emptyWithoutAssignment: number
  readonly crmSchoolsWithInteraction: number
  readonly medianStudentsPerPopulatedClass: number | null
}

// Seuils par défaut (PRD acquisition-classes §3.2), modifiables par le porteur après la première lecture.
const MIN_TEACHERS = 10
const MIN_SCHOOLS_WITH_INTERACTION = 10
const MAX_BLOCKED_PERCENT = 30
const MIN_TICKED_PERCENT = 50
const MIN_POPULATED_PERCENT = 50
const MIN_MEDIAN_STUDENTS = 10

/** Désigne le goulot d'acquisition des classes (ADR-0138, 0024). */
export const AdoptionVerdict = {
  MIN_TEACHERS,
  MIN_SCHOOLS_WITH_INTERACTION,
  MAX_BLOCKED_PERCENT,
  MIN_TICKED_PERCENT,
  MIN_POPULATED_PERCENT,
  MIN_MEDIAN_STUDENTS,

  /** Les étapes se lisent dans l'ordre : le premier goulot atteint est retenu. */
  call(counters: AdoptionCounters): AdoptionBottleneck {
    const { e1, blocked, e2, e3, e4 } = counters
    if (e1 < MIN_TEACHERS) return counters.crmSchoolsWithInteraction < MIN_SCHOOLS_WITH_INTERACTION ? "awareness" : "teachers"
    if (blocked * 100 >= e1 * MAX_BLOCKED_PERCENT) return "no_open_class"
    if (e3 * 100 < e2 * MIN_TICKED_PERCENT) return "no_class_ticked"
    if (e4 * 100 < e3 * MIN_POPULATED_PERCENT) return emptyClassBottleneck(counters.emptyWithAssignment, counters.emptyWithoutAssignment)

    return (counters.medianStudentsPerPopulatedClass ?? 0) < MIN_MEDIAN_STUDENTS ? "code_ignored" : "none"
  },
}

/** Plus de la moitié des enseignants à classe vide ont donné un devoir : les élèves sont absents ; sinon le code n'est pas parti. */
const emptyClassBottleneck = (withAssignment: number, withoutAssignment: number): AdoptionBottleneck =>
  withAssignment * 2 > withAssignment + withoutAssignment ? "code_ignored" : "code_not_shared"
