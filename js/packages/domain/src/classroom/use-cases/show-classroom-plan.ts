import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { type Result, success } from "../../shared/result.ts"
import { type ClassroomPlanSheet, DefaultClassroomPlan } from "../entities/default-classroom-plan.ts"
import type { ManageClassroomPlanPolicy } from "../policies/manage-classroom-plan-policy.ts"
import type { ClassroomPlanRepositoryPort } from "../ports/classroom-plan-repository-port.ts"

type Dependencies = {
  classroomPlan: ClassroomPlanRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  policy: ManageClassroomPlanPolicy
}

/** Le barème des classes, comme l'écran le montre. */
export class ShowClassroomPlan {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden. */
  async call({ actor }: { actor: Actor | null }): Promise<Result<ClassroomPlanSheet>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    const plan = await this.#deps.classroomPlan.plan()
    return success(DefaultClassroomPlan.sheet({ plan, lookup: await this.#deps.taxonomy.lookup() }))
  }
}
