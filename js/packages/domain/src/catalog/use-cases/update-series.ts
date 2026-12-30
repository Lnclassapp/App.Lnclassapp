import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { SeriesInput } from "../dtos/series-input.ts"
import { Series } from "../entities/series.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe renomme une série, jamais son slug ; geste au journal. */
export class UpdateSeries {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** → la série | forbidden | not_found | invalid | conflict (nom pris) */
  async call({ actor, slug, dto }: { actor: Actor | null; slug: string; dto: SeriesInput }): Promise<Result<Series>> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const current = await taxonomy.findSeries({ slug })
    if (current === null) return failure("not_found")
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    return transaction.call(async () => {
      const series = new Series({ id: current.id, slug: current.slug, name: dto.name })
      const updated = await taxonomy.updateSeries({ series })
      if (updated.ok) {
        const metadata = { change: "series.updated", slug: current.slug }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Series", id: current.id, metadata })
      }
      return updated
    })
  }
}
