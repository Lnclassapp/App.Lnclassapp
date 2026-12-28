import type { Actor } from "../../identity/entities/actor.ts"
import { systemClock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { BriefingPrompt } from "../entities/briefing-prompt.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import { type GenerationDependencies, type RequestedGeneration, requestGeneration, STALE_AFTER_MS } from "./start-generation.ts"

type Dependencies = GenerationDependencies & {
  inputs: { call(input: { publicId: string }): Promise<BriefingPrompt | null> }
  policy: ManageCrmPolicy
}

/** La fiche de briefing d'une école, avant un appel. */
export class RequestBriefing {
  static readonly STALE_AFTER_MS = STALE_AFTER_MS
  static readonly KIND = "briefing"
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, not_found, unavailable (file refusée), conflict */
  async call({ actor, schoolPublicId }: { actor: Actor | null; schoolPublicId: string }): Promise<Result<RequestedGeneration>> {
    const { inputs, policy, clock = systemClock, ...deps } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const prompt = await inputs.call({ publicId: schoolPublicId })
    if (prompt === null) return failure("not_found")

    const { schoolId, fingerprint } = prompt
    const requestedById = allowed.value.userId
    return requestGeneration({ ...deps, clock }, { kind: RequestBriefing.KIND, schoolId, followUpId: null, fingerprint, requestedById })
  }
}
