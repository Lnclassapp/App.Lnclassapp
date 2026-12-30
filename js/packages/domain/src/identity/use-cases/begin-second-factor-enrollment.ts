import { type Result, success } from "../../shared/result.ts"
import type { SessionState } from "../entities/session-state.ts"
import type { SecondFactorPolicy } from "../policies/second-factor-policy.ts"
import type { SecondFactorEnrollment, SecondFactorRepositoryPort } from "../ports/second-factor-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { sessionAccount } from "./session-account.ts"

type Dependencies = { users: UserRepositoryPort; secondFactors: SecondFactorRepositoryPort; policy: SecondFactorPolicy }

/** Ouvre l'activation TOTP d'un compte de l'équipe non confirmé : secret et URI du QR code (ADR-0031). */
export class BeginSecondFactorEnrollment {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  async call({ session }: { session: SessionState }): Promise<Result<SecondFactorEnrollment>> {
    const allowed = this.#deps.policy.call({ actor: null, session, step: "enroll" })
    if (!allowed.ok) return allowed

    const { contact } = await sessionAccount(this.#deps.users, session)
    return success(await this.#deps.secondFactors.beginEnrollment({ userId: session.userId, label: contact }))
  }
}
