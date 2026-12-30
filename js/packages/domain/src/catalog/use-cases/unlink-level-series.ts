import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe retire une série d'un niveau, tant qu'aucune classe ni aucun cours n'utilise le couple ; geste au journal. */
export class UnlinkLevelSeries {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** forbidden | not_found | conflict { base: ["referenced"] } */
  async call({ actor, levelSlug, seriesSlug }: { actor: Actor | null; levelSlug: string; seriesSlug: string }): Promise<Result> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const level = await taxonomy.findLevel({ slug: levelSlug })
    const series = await taxonomy.findSeries({ slug: seriesSlug })
    if (level === null || series === null) return failure("not_found")

    return transaction.call(async () => {
      const unlinked = await taxonomy.unlink({ levelId: level.id, seriesId: series.id })
      if (unlinked.ok) {
        const metadata = { change: "level_series.unlinked", level: level.slug, series: series.slug }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Series", id: series.id, metadata })
      }
      return unlinked
    })
  }
}
