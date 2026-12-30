import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Series } from "../entities/series.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe supprime une série que rien n'utilise ; geste au journal. */
export class DeleteSeries {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** → la série supprimée | forbidden | not_found | conflict { base: ["referenced"] } */
  async call({ actor, slug }: { actor: Actor | null; slug: string }): Promise<Result<Series>> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const series = await taxonomy.findSeries({ slug })
    if (series === null) return failure("not_found")

    return transaction.call(async () => {
      const deleted = await taxonomy.deleteSeries({ id: series.id })
      if (!deleted.ok) return deleted

      const metadata = { change: "series.deleted", slug: series.slug }
      await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Series", id: series.id, metadata })
      return success(series)
    })
  }
}
