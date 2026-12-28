import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import { SessionLifetime } from "../entities/session-lifetime.ts"
import type { SessionState } from "../entities/session-state.ts"
import type { SessionPolicy } from "../policies/session-policy.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  sessions: SessionRepositoryPort
  users: UserRepositoryPort
  policy: SessionPolicy
  digestKey: string | Uint8Array
  clock: Clock
}

/** actor est null pour un compte de l'équipe dont le second facteur n'est pas vérifié (ADR-0031). */
export type ResolvedSession = { readonly actor: Actor | null; readonly session: SessionState }

/** À chaque requête : retrouve la session du cookie, ferme une session périmée et rend l'acteur (ADR-0050). */
export class ResolveSession {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden (aucune session) | expired (la ligne est détruite) */
  async call({ token }: { token: string | null }): Promise<Result<ResolvedSession>> {
    const { sessions, policy, clock } = this.#deps
    const found = await this.#find(token)
    const allowed = policy.call({ actor: null, session: found })
    if (!allowed.ok) return allowed

    const session = present(found)
    const { id, role, createdAt, lastSeenAt } = session
    const now = clock.now()
    if (SessionLifetime.isExpired({ role, createdAt, lastSeenAt, now })) {
      await sessions.destroy({ id })
      return failure("expired")
    }
    if (SessionLifetime.isTouchDue({ lastSeenAt, now })) await sessions.touch({ id, at: now })
    return success({ actor: await this.#actorFor(session), session })
  }

  async #find(token: string | null): Promise<SessionState | null> {
    if (!token) return null

    return this.#deps.sessions.findByTokenDigest({ tokenDigest: SecretDigest.hmac(token, { key: this.#deps.digestKey }) })
  }

  async #actorFor({ isTeam, isVerified, userId, currentSchoolId }: SessionState): Promise<Actor | null> {
    return isTeam && !isVerified ? null : this.#deps.users.actorFor({ userId, currentSchoolId })
  }
}
