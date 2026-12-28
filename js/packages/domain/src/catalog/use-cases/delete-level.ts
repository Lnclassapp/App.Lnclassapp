import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe supprime un niveau que rien n'utilise, sans aucune cascade ; geste au journal. */
export class DeleteLevel {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** forbidden | not_found | conflict { base: ["referenced"] } */
  async call({ actor, slug }: { actor: Actor | null; slug: string }): Promise<Result> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const level = await taxonomy.findLevel({ slug })
    if (level === null) return failure("not_found")

    return transaction.call(async () => {
      const deleted = await taxonomy.deleteLevel({ id: level.id })
      if (deleted.ok) {
        const metadata = { operation: "delete", slug: level.slug }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Level", id: level.id, metadata })
      }
      return deleted
    })
  }
}
