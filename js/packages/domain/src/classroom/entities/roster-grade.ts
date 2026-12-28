import { Grading } from "../../assessment/entities/grading.ts"

const GROUPS = { "0-10": { min: 0, max: 10 }, "11-15": { min: 11, max: 15 }, "16-20": { min: 16, max: 20 } } as const
const UNGRADED = "none"
/** L'ordre du sélecteur, et celui du choix par défaut. */
const KEYS = ["0-10", "11-15", "16-20", UNGRADED] as const

export type RosterGradeGroup = (typeof KEYS)[number]

const isGroup = (value: string | null): value is RosterGradeGroup => (KEYS as readonly (string | null)[]).includes(value)

/** Note sur 20 d'un élève dans sa classe et son groupe de la liste (ADR-0097 §4.7). */
export const RosterGrade = {
  GROUPS,
  UNGRADED,
  KEYS,

  /** meanBest : moyenne, en pourcentage, de ses meilleurs scores aux exercices assignés ; null s'il n'en a fait aucun. */
  gradeFor: (meanBest: number | null): number | null => (meanBest === null ? null : Grading.gradeOn20(meanBest)),

  groupFor(grade: number | null): RosterGradeGroup {
    if (grade === null) return UNGRADED
    const group = KEYS.find((key) => key !== UNGRADED && grade >= GROUPS[key].min && grade <= GROUPS[key].max)
    if (group === undefined) throw new RangeError(`note hors barème : ${grade}`)
    return group
  },

  /** Le groupe demandé (paramètre `note`) s'il est connu, même vide ; sinon le premier non vide depuis 0–10 ; classe sans élève : 0–10. */
  selected(requested: string | null, counts: Readonly<Partial<Record<RosterGradeGroup, number>>>): RosterGradeGroup {
    if (isGroup(requested)) return requested
    return KEYS.find((key) => (counts[key] ?? 0) > 0) ?? KEYS[0]
  },
}
