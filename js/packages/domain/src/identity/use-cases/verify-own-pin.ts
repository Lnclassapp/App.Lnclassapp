import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import { Lockout } from "../entities/lockout.ts"
import type { User } from "../entities/user.ts"
import type { UpdateSelfPolicy } from "../policies/update-self-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { LoginAttemptRepositoryPort } from "../ports/login-attempt-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { Authenticate } from "./authenticate.ts"
import { present } from "./present.ts"

type Dependencies = {
  users: UserRepositoryPort
  loginAttempts: LoginAttemptRepositoryPort
  auditLog: AuditLogPort
  policy: UpdateSelfPolicy
  clock: Clock
}

/** Revérifie le PIN actuel de son propre compte ; l'échec compte et verrouille comme la connexion (ADR-0055). */
export class VerifyOwnPin {
  /** Le compteur de la connexion : un PIN faux ici rapproche du même verrouillage. */
  static readonly KIND = Authenticate.KIND
  static readonly INVALID = { current_pin: ["incorrect"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** user : le compte de l'acteur. → forbidden | invalid | locked { retry_after } */
  async call({ actor, user, pin, ip }: { actor: Actor | null; user: User; pin: string; ip: string | null }): Promise<Result> {
    const allowed = this.#deps.policy.call({ actor, target: user })
    if (!allowed.ok) return allowed

    const { users, loginAttempts, clock } = this.#deps
    const { KIND } = VerifyOwnPin
    const contact = present(user.contact)
    const now = clock.now()
    const failures = await loginAttempts.consecutiveFailures({ contact, kind: KIND })
    const locked = this.#locked(failures.count, failures.lastFailedAt, now)
    if (locked) return locked

    const succeeded = (await users.authenticate({ contact, pin })) !== null
    // Un succès remet le compteur à zéro, comme une connexion réussie.
    await loginAttempts.record({ contact, userId: user.id, ip, succeeded, kind: KIND, at: now })
    return succeeded ? success() : this.#reject(user.id, failures.count + 1, ip, now)
  }

  /** Le verrouillage que la connexion suivante trouverait : l'API ferme alors la session en cours. */
  async #reject(userId: number, failures: number, ip: string | null, now: Date): Promise<Failure> {
    if (Lockout.isTierReached(failures)) {
      await this.#deps.auditLog.record({
        action: "login.locked",
        actorId: null,
        subjectType: "User",
        subjectId: userId,
        metadata: { kind: VerifyOwnPin.KIND, failures },
        ip,
        at: now,
      })
    }
    return this.#locked(failures, now, now) ?? failure("invalid", VerifyOwnPin.INVALID)
  }

  #locked(failures: number, lastFailedAt: Date | null, now: Date): Failure | null {
    const retryAfter = Lockout.retryAfter({ failures, lastFailedAt, now })
    return retryAfter ? failure("locked", { retry_after: [retryAfter] }) : null
  }
}
