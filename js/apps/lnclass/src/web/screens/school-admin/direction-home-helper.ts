import type { GapModel, RatioModel } from "#contracts/school-admin/classrooms.ts"
import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { scope } from "#i18n/index.ts"

const figures = scope(classrooms, "school_admin.classrooms.figures")
const gap = scope(classrooms, "school_admin.classrooms.adoption.gap")

/** « 27 sur 38 », en toutes lettres ; « — » sans dénominateur. */
export const directionRatio = ({ done, total }: RatioModel): string => (total === 0 ? figures(".none") : figures(".ratio", { done, total }))

/** « 3 semaines », « 2 mois », jamais des jours. */
export const gapText = ({ unit, count }: Exclude<GapModel, { unit: "never" }>): string => gap(`.${unit}`, { count })

/** L'écart, en élèves, avec les 7 jours d'avant : « ↑ 13 de plus » ; null sans comparaison. */
export function directionChangeText(change: number | null): string | null {
  if (change === null) return null
  if (change === 0) return figures(".change.same")
  return figures(change > 0 ? ".change.up" : ".change.down", { count: Math.abs(change) })
}
