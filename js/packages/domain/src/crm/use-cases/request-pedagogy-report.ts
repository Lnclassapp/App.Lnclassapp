import type { Actor } from "../../identity/entities/actor.ts"
import { systemClock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Generation } from "../entities/generation.ts"
import type { PedagogyReportPrompt } from "../entities/pedagogy-report-prompt.ts"
import type { ManageCrmPolicy } from "../policies/manage-crm-policy.ts"
import { type GenerationDependencies, requestGeneration, STALE_AFTER_MS } from "./start-generation.ts"

type Dependencies = GenerationDependencies & {
  inputs: { call(input: { publicId: string }): Promise<PedagogyReportPrompt | null> }
  policy: ManageCrmPolicy
}

/** generation null : l'école n'a pas assez d'activité, rien n'a été demandé au modèle. */
export type RequestedPedagogyReport = { readonly generation: Generation | null; readonly reused: boolean }

/** La synthèse du rapport pédagogique d'une école. */
export class RequestPedagogyReport {
  static readonly STALE_AFTER_MS = STALE_AFTER_MS
  static readonly KIND = "pedagogy_report"
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden, not_found, unavailable (file refusée), conflict */
  async call({ actor, schoolPublicId }: { actor: Actor | null; schoolPublicId: string }): Promise<Result<RequestedPedagogyReport>> {
    const { inputs, policy, clock = systemClock, ...deps } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const prompt = await inputs.call({ publicId: schoolPublicId })
    if (prompt === null) return failure("not_found")
    if (!prompt.isActivity) return success({ generation: null, reused: false })

    const { schoolId, fingerprint } = prompt
    const requestedById = allowed.value.userId
    return requestGeneration(
      { ...deps, clock },
      { kind: RequestPedagogyReport.KIND, schoolId, followUpId: null, fingerprint, requestedById },
    )
  }
}
