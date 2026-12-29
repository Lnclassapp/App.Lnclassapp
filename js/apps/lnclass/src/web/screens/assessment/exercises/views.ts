import { lazyRouteComponent } from "@tanstack/react-router"
import type { ExerciseModel } from "#contracts/assessment/exercises.ts"

// Le téléphone de l'élève ne télécharge pas les parties des adultes ; le `loader` les attend, comme `courses/views.ts`.
export const Assign = lazyRouteComponent(() => import("./assign.tsx"), "Assign")
export const StatusMenu = lazyRouteComponent(() => import("./status-menu.tsx"), "StatusMenu")

export async function withAdultParts(exercise: ExerciseModel): Promise<ExerciseModel> {
  await Promise.all([exercise.targets && Assign.preload?.(), exercise.status && StatusMenu.preload?.()])
  return exercise
}
