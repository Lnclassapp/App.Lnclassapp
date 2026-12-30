import type { Actor } from "../../identity/entities/actor.ts"
import { systemClock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { WhatsappDraftPrompt } from "../entities/whatsapp-draft-prompt.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import { type GenerationDependencies, type RequestedGeneration, requestGeneration, STALE_AFTER_MS } from "./start-generation.ts"

type Dependencies = GenerationDependencies & {
  /** null : relance inconnue ou déjà faite. */
  inputs: { call(input: { publicId: string }): Promise<WhatsappDraftPrompt | null> }
  policy: ManageCrmPolicy
}

/** Le brouillon WhatsApp d'une relance. */
export class RequestWhatsappDraft {
  static readonly STALE_AFTER_MS = STALE_AFTER_MS
  static readonly KIND = "whatsapp_draft"
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, not_found, unavailable (file refusée), conflict (un brouillon est en cours pour une autre relance de l'école) */
  async call({ actor, followUpPublicId }: { actor: Actor | null; followUpPublicId: string }): Promise<Result<RequestedGeneration>> {
    const { inputs, policy, clock = systemClock, ...deps } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const prompt = await inputs.call({ publicId: followUpPublicId })
    if (prompt === null) return failure("not_found")

    const { schoolId, followUpId, fingerprint } = prompt
    const requestedById = allowed.value.userId
    return requestGeneration({ ...deps, clock }, { kind: RequestWhatsappDraft.KIND, schoolId, followUpId, fingerprint, requestedById })
  }
}
