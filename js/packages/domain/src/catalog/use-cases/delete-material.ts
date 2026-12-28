import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe supprime une matière qu'aucun cours ni enseignant ne porte ; geste au journal. */
export class DeleteMaterial {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** forbidden | not_found | conflict { base: ["referenced"] } */
  async call({ actor, slug }: { actor: Actor | null; slug: string }): Promise<Result> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const material = await taxonomy.findMaterial({ slug })
    if (material === null) return failure("not_found")

    return transaction.call(async () => {
      const deleted = await taxonomy.deleteMaterial({ id: material.id })
      if (deleted.ok) {
        const metadata = { change: "deleted", slug: material.slug, name: material.name }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Material", id: material.id, metadata })
      }
      return deleted
    })
  }
}
