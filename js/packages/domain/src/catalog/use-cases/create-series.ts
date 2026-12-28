import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { SeriesInput } from "../dtos/series-input.ts"
import { Series } from "../entities/series.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe crée une série ; geste au journal. */
export class CreateSeries {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** → la série | forbidden | invalid | conflict (nom pris) */
  async call({ actor, dto }: { actor: Actor | null; dto: SeriesInput }): Promise<Result<Series>> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    return transaction.call(async () => {
      const created = await taxonomy.createSeries({ series: new Series({ name: dto.name }) })
      if (created.ok) {
        const metadata = { change: "series.created", slug: created.value.slug }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Series", id: created.value.id, metadata })
      }
      return created
    })
  }
}
