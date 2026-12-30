import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { LevelInput } from "../dtos/level-input.ts"
import { Level } from "../entities/level.ts"
import { authorize, recordTaxonomyChange, type TaxonomyAction } from "./team-action.ts"

/** L'équipe modifie un niveau, jamais son slug ; geste au journal. */
export class UpdateLevel {
  readonly #deps: TaxonomyAction

  constructor(deps: TaxonomyAction) {
    this.#deps = deps
  }

  /** → le niveau | forbidden | not_found | invalid | conflict (nom ou position pris) */
  async call({ actor, slug, dto }: { actor: Actor | null; slug: string; dto: LevelInput }): Promise<Result<Level>> {
    const { taxonomy, transaction, policy } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const current = await taxonomy.findLevel({ slug })
    if (current === null) return failure("not_found")
    if (!dto.errors.empty) return failure("invalid", dto.errors.toRecord())

    // L'identifiant et le slug viennent du niveau enregistré, jamais de la saisie (ADR-0029).
    const level = new Level({ id: current.id, slug: current.slug, ...dto.levelAttributes })
    if (!level.errors.empty) return failure("invalid", level.errors.toRecord())

    return transaction.call(async () => {
      const updated = await taxonomy.updateLevel({ level })
      if (updated.ok) {
        const metadata = { operation: "update", slug: level.slug }
        await recordTaxonomyChange(this.#deps, { actor: allowed.value, type: "Level", id: level.id, metadata })
      }
      return updated
    })
  }
}
