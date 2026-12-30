import { type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import { compareText } from "../../shared/natural-key.ts"
import { AdoptionWindow, type AdoptionWindowSpan } from "./adoption-window.ts"

/**
 * lastAssignmentOn : le dernier devoir donné dans cet établissement, jamais null s'il y en a eu un ; joinedOn : son
 * rattachement ; classroomsCount : ses classes actives de l'année dans cet établissement ; material : libellé ou null.
 */
export type TeacherAdoptionTeacher = {
  readonly publicId: string
  readonly firstName: string
  readonly name: string
  readonly material: string | null
  readonly classroomsCount: number
  readonly lastAssignmentOn: CalendarDate | null
  readonly joinedOn: CalendarDate
}
/** Jamais des jours. */
export type TeacherAdoptionGap =
  { readonly unit: "weeks" | "months"; readonly count: number } | { readonly unit: "never"; readonly count: null }
/** « inactive » : une classe, aucun devoir dans la fenêtre. */
export type TeacherAdoptionNudge =
  | { readonly kind: "inactive"; readonly teacher: TeacherAdoptionTeacher; readonly gap: TeacherAdoptionGap }
  | { readonly kind: "without_classroom"; readonly teacher: TeacherAdoptionTeacher; readonly gap: null }
export type TeacherAdoptionResult = {
  readonly total: number
  readonly adopted: number
  readonly nudges: readonly TeacherAdoptionNudge[]
}

const MONTHS_FROM = 60
const MONTH = 30
/** Qui n'a jamais donné de devoir est le plus ancien. */
const NEVER: CalendarDate = "0000-01-01"

const isAdopted = (teacher: TeacherAdoptionTeacher, span: AdoptionWindowSpan): boolean =>
  teacher.lastAssignmentOn !== null && span.cover(teacher.lastAssignmentOn)

function gap(last: CalendarDate | null, today: CalendarDate): TeacherAdoptionGap {
  if (last === null) return { unit: "never", count: null }
  const days = daysBetween(last, today)
  return days < MONTHS_FROM
    ? { unit: "weeks", count: Math.max(Math.floor(days / AdoptionWindow.DAYS), 1) }
    : { unit: "months", count: Math.floor(days / MONTH) }
}

const oldestFirst =
  (date: (teacher: TeacherAdoptionTeacher) => CalendarDate) =>
  (a: TeacherAdoptionTeacher, b: TeacherAdoptionTeacher): number =>
    compareText(date(a), date(b)) || compareText(a.name, b.name)

/** « N sur M ont donné un devoir », et un geste par enseignant à relancer. */
export const TeacherAdoption = {
  MONTHS_FROM,
  MONTH,
  /** Les gestes dans l'ordre de la carte : les inactifs, puis les sans-classe, le plus ancien d'abord. */
  call({ teachers, window }: { teachers: readonly TeacherAdoptionTeacher[]; window: AdoptionWindow }): TeacherAdoptionResult {
    const others = teachers.filter((teacher) => !isAdopted(teacher, window.current))
    const inactive = others.filter((it) => it.classroomsCount > 0).sort(oldestFirst((it) => it.lastAssignmentOn ?? NEVER))
    const without = others.filter((it) => it.classroomsCount === 0).sort(oldestFirst((it) => it.joinedOn))
    return {
      total: teachers.length,
      adopted: teachers.length - others.length,
      nudges: [
        ...inactive.map((teacher) => ({ kind: "inactive" as const, teacher, gap: gap(teacher.lastAssignmentOn, window.current.to) })),
        ...without.map((teacher) => ({ kind: "without_classroom" as const, teacher, gap: null })),
      ],
    }
  },
}
