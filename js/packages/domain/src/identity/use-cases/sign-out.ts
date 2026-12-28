import type { PushSubscriptionRepositoryPort } from "../../communication/ports/push-subscription-repository-port.ts"
import { type Result, success } from "../../shared/result.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { SessionPolicy } from "../policies/session-policy.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"

type Dependencies = {
  sessions: SessionRepositoryPort
  pushSubscriptions: PushSubscriptionRepositoryPort
  policy: SessionPolicy
  digestKey: string | Uint8Array
}

/** Ferme la session du cookie (ADR-0050). */
export class SignOut {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Toujours un succès, même quand la session n'existe plus. */
  async call({ token }: { token: string | null }): Promise<Result> {
    const { sessions, pushSubscriptions, policy, digestKey } = this.#deps
    const session = await sessions.findByTokenDigest({ tokenDigest: SecretDigest.hmac(token, { key: digestKey }) })
    if (session && policy.call({ actor: null, session }).ok) {
      // L'abonnement de l'appareil part avec sa session (une session expirée le garde, la clé est en SET NULL).
      await pushSubscriptions.deleteForSessions({ sessionIds: [session.id] })
      await sessions.destroy({ id: session.id })
    }
    return success()
  }
}
