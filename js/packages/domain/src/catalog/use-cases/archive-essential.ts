import type { Actor } from "../../identity/entities/actor.ts"
import { transitionContentStatus } from "../../shared/content-status.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Essential } from "../entities/essential.ts"
import type { EssentialRepositoryPort } from "../ports/essential-repository-port.ts"
import { authorize, type JournaledAction } from "./team-action.ts"

/** L'équipe archive une fiche publiée : ni ses exercices ni les assignations ne changent (ADR-0036). */
export class ArchiveEssential {
  readonly #deps: JournaledAction & { essentials: EssentialRepositoryPort }

  constructor(deps: JournaledAction & { essentials: EssentialRepositoryPort }) {
    this.#deps = deps
  }

  /** → la fiche relue | forbidden | not_found | conflict { base: ["transition_not_allowed"] } */
  async call({ actor, slug }: { actor: Actor | null; slug: string }): Promise<Result<Essential | null>> {
    const { essentials, auditLog, transaction, policy, clock } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const essential = await essentials.findBySlug({ slug })
    if (essential === null) return failure("not_found")

    const transition = transitionContentStatus({
      from: essential.status,
      to: "archived",
      parentPublished: essential.isCoursePublished,
    })
    if (!transition.ok) return transition

    return transaction.call(async () => {
      const at = clock.now()
      await essentials.transition({ id: essential.id, to: "archived", at })
      await auditLog.record({
        action: "content.archived",
        actorId: allowed.value.userId,
        at,
        subjectType: "Essential",
        subjectId: essential.id,
        metadata: { slug: essential.slug },
      })
      return success(await essentials.findBySlug({ slug: essential.slug }))
    })
  }
}
