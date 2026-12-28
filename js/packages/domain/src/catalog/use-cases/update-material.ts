import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { MaterialInput } from "../dtos/material-input.ts"
import { Material } from "../entities/material.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

const JOURNALED = ["name", "shortname", "category"] as const

/** L'équipe modifie une matière, jamais son slug ; avant et après au journal. */
export class UpdateMaterial {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** → la matière | forbidden | not_found | invalid | conflict (nom ou abrégé pris) */
  async call({ actor, slug, dto }: { actor: Actor | null; slug: string; dto: MaterialInput }): Promise<Result<Material>> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const current = await taxonomy.findMaterial({ slug })
    if (current === null) return failure("not_found")
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    return transaction.call(async () => {
      const { name, shortname, category } = dto
      const material = new Material({ id: current.id, slug: current.slug, name, shortname, category })
      const updated = await taxonomy.updateMaterial({ material })
      if (updated.ok) {
        const after = updated.value
        const metadata = { change: "updated", slug: after.slug, changes: changesBetween(current, after) }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Material", id: after.id, metadata })
      }
      return updated
    })
  }
}

const changesBetween = (before: Material, after: Material) =>
  Object.fromEntries(JOURNALED.filter((key) => before[key] !== after[key]).map((key) => [key, [before[key], after[key]]]))
