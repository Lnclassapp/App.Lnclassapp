import type { ClassroomPlan, ClassroomPlanEntry } from "../entities/classroom-plan.ts"

export interface ClassroomPlanRepositoryPort {
  /** Tout le barème, lu en une fois. */
  plan(): Promise<ClassroomPlan>
  /** Chaque entrée remplace le nombre de même (type, niveau, série), ou s'ajoute. */
  save(input: { entries: readonly ClassroomPlanEntry[]; at: Date }): Promise<void>
}
