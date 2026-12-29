import type { PrepareSheetHeading, PrepareSheetTargets } from "#contracts/catalog/prepare-sheets.ts"
import { queryParam } from "#server/http/body.ts"
import type { AppContext } from "#server/http/env.ts"
import type { Prepare, PrepareExercise, PrepareSheet } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { sheetTargets } from "./sheet-models.ts"

/** Le cartouche d'une feuille de la leçon. */
export const sheetHeading = (
  { materialName, levelName }: Prepare,
  { domId, kind, number, title, total, note }: PrepareSheet,
  course: { slug: string; name: string },
): PrepareSheetHeading => ({
  courseSlug: course.slug,
  courseName: course.name,
  materialName,
  levelName,
  sheet: { domId, kind, number, title, total, note },
})

/** Les classes où assigner cette feuille, et ce qui y est déjà : jamais les autres exercices de la leçon. */
export function targetsOf({ targets }: Prepare, { exercises }: PrepareSheet, classroomPublicId?: string): PrepareSheetTargets | null {
  const found = sheetTargets(targets, classroomPublicId)
  if (!targets || !found) return null
  const states = Object.entries(found.states).filter(([exercise]) => exercises.some(({ publicId }) => publicId === exercise))
  return { classrooms: found.classrooms, states: Object.fromEntries(states), scopeLabel: targets.scopeLabel }
}

/** « Refaire l'exercice » (`?redo=`) : seulement un exercice de la feuille ; toute autre valeur est ignorée. */
export function redoOf(c: AppContext, exercises: readonly PrepareExercise[]): string | null {
  const requested = queryParam(c, "redo")
  return exercises.find(({ publicId }) => publicId === requested)?.publicId ?? null
}
