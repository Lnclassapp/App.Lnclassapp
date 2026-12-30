import type { Actor } from "../../identity/entities/actor.ts"
import { transitionContentStatus } from "../../shared/content-status.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Essential } from "../entities/essential.ts"
import type { EssentialRepositoryPort } from "../ports/essential-repository-port.ts"
import { authorize, type JournaledAction } from "./team-action.ts"

/** L'équipe publie une fiche d'un cours publié ; geste au journal. */
export class PublishEssential {
  readonly #deps: JournaledAction & { essentials: EssentialRepositoryPort }

  constructor(deps: JournaledAction & { essentials: EssentialRepositoryPort }) {
    this.#deps = deps
  }

  /** → la fiche relue | forbidden | not_found | conflict { base: ["parent_not_published" | "transition_not_allowed"] } */
  async call({ actor, slug }: { actor: Actor | null; slug: string }): Promise<Result<Essential | null>> {
    const { essentials, auditLog, transaction, policy, clock } = this.#deps
    const allowed = authorize(policy, actor)
    if (!allowed.ok) return allowed

    const essential = await essentials.findBySlug({ slug })
    if (essential === null) return failure("not_found")

    const transition = transitionContentStatus({
      from: essential.status,
      to: "published",
      parentPublished: essential.isCoursePublished,
    })
    if (!transition.ok) return transition

    return transaction.call(async () => {
      // Une modification qui suit attend ce verrou et voit la fiche publiée.
      await essentials.lock({ id: essential.id })

      const at = clock.now()
      await essentials.transition({ id: essential.id, to: "published", at })
      await auditLog.record({
        action: "content.published",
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
