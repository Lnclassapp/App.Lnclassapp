import { ClassroomPlanDefaults } from "../../classroom/entities/classroom-plan-defaults.ts"
import type { ClassroomPlanRepositoryPort } from "../../classroom/ports/classroom-plan-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { LevelInput } from "../dtos/level-input.ts"
import { Level } from "../entities/level.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe crée un niveau ; un niveau du premier cycle au code connu reçoit ses nombres par défaut au barème (ADR-0058, D1). */
export class CreateLevel {
  readonly #deps: TaxonomyAction & { classroomPlan: ClassroomPlanRepositoryPort }

  constructor(deps: TaxonomyAction & { classroomPlan: ClassroomPlanRepositoryPort }) {
    this.#deps = deps
  }

  /** → le niveau | forbidden | invalid | conflict (nom ou position pris) */
  async call({ actor, dto }: { actor: Actor | null; dto: LevelInput }): Promise<Result<Level>> {
    const { taxonomy, classroomPlan, auditLog, transaction, policy, clock } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    const level = new Level(dto.levelAttributes)
    if (!level.errors.empty) return failure("invalid", level.errors.toRecord())

    return transaction.call(async () => {
      const created = await taxonomy.createLevel({ level })
      if (!created.ok) return created

      const { id, slug, isFirstCycle } = created.value
      await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Level", id, metadata: { operation: "create", slug } })
      if (isFirstCycle) {
        await ClassroomPlanDefaults.fill({
          classroomPlan,
          auditLog,
          actor: allowed.value,
          level: created.value,
          series: null,
          at: clock.now(),
        })
      }
      return created
    })
  }
}
