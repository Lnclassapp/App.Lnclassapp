import { ClassroomPlanDefaults } from "../../classroom/entities/classroom-plan-defaults.ts"
import type { ClassroomPlanRepositoryPort } from "../../classroom/ports/classroom-plan-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe ouvre une série à un niveau ; le couple nouveau reçoit ses nombres par défaut au barème, jamais écrasés (ADR-0058, D1). */
export class LinkLevelSeries {
  readonly #deps: TaxonomyAction & { classroomPlan: ClassroomPlanRepositoryPort }

  constructor(deps: TaxonomyAction & { classroomPlan: ClassroomPlanRepositoryPort }) {
    this.#deps = deps
  }

  /** forbidden | not_found | invalid { base: ["first_cycle"] } | conflict { base: ["already_linked"] } */
  async call(input: { actor: Actor | null; levelSlug: string; seriesSlug: string }): Promise<Result> {
    const { taxonomy, classroomPlan, auditLog, transaction, policy, clock } = this.#deps
    const allowed = authorize(policy, input.actor)
    if (!allowed.ok) return allowed

    const actor = allowed.value
    const level = await taxonomy.findLevel({ slug: input.levelSlug })
    const series = await taxonomy.findSeries({ slug: input.seriesSlug })
    if (level === null || series === null) return failure("not_found")
    // Les séries n'existent qu'au second cycle, comme dans DefaultClassroomPlan.
    if (level.isFirstCycle) return failure("invalid", { base: ["first_cycle"] })

    const at = clock.now()
    return transaction.call(async () => {
      const linked = await taxonomy.link({ levelId: level.id, seriesId: series.id, at })
      if (linked.ok) {
        const metadata = { change: "level_series.linked", level: level.slug, series: series.slug }
        await recordTaxonomyChange(this.#deps, { actor, type: "Series", id: series.id, metadata, at })
        await ClassroomPlanDefaults.fill({ classroomPlan, auditLog, actor, level, series, at })
      }
      return linked
    })
  }
}
