import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { MaterialInput } from "../dtos/material-input.ts"
import { Material } from "../entities/material.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe crée une matière ; geste au journal. */
export class CreateMaterial {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** → la matière | forbidden | invalid | conflict (nom ou abrégé pris) */
  async call({ actor, dto }: { actor: Actor | null; dto: MaterialInput }): Promise<Result<Material>> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    return transaction.call(async () => {
      const { name, shortname, category } = dto
      const created = await taxonomy.createMaterial({ material: new Material({ name, shortname, category }) })
      if (created.ok) {
        const metadata = { change: "created", slug: created.value.slug }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Material", id: created.value.id, metadata })
      }
      return created
    })
  }
}
