import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { SecondFactorCodeInput } from "../dtos/second-factor-code-input.ts"
import { Lockout } from "../entities/lockout.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { SessionState } from "../entities/session-state.ts"
import type { SecondFactorPolicy } from "../policies/second-factor-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { LoginAttemptRepositoryPort } from "../ports/login-attempt-repository-port.ts"
import type { SecondFactorRepositoryPort } from "../ports/second-factor-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"
import { sessionAccount } from "./session-account.ts"

type Dependencies = {
  users: UserRepositoryPort
  secondFactors: SecondFactorRepositoryPort
  sessions: SessionRepositoryPort
  loginAttempts: LoginAttemptRepositoryPort
  auditLog: AuditLogPort
  policy: SecondFactorPolicy
  digestKey: string | Uint8Array
  clock: Clock
}

/** Second facteur d'une session de l'équipe : code TOTP ou code de secours, avec le verrouillage de la connexion (ADR-0031). */
export class VerifySecondFactor {
  static readonly KIND = "second_factor"
  static readonly INVALID = { code: ["invalid"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden | invalid | locked { retry_after } */
  async call({ session, dto, ip }: { session: SessionState; dto: SecondFactorCodeInput; ip: string | null }): Promise<Result> {
    const { KIND } = VerifySecondFactor
    const { policy, users, loginAttempts, sessions, clock } = this.#deps
    const allowed = policy.call({ actor: null, session, step: "verify" })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const now = clock.now()
    const contact = present((await sessionAccount(users, session)).contact)
    const failures = await loginAttempts.consecutiveFailures({ contact, kind: KIND })
    const retryAfter = Lockout.retryAfter({ failures: failures.count, lastFailedAt: failures.lastFailedAt, now })
    if (retryAfter) return failure("locked", { retry_after: [retryAfter] })

    const succeeded = await this.#accepts(session.userId, dto, ip, now)
    await loginAttempts.record({ contact, userId: session.userId, ip, succeeded, kind: KIND, at: now })
    if (!succeeded) return this.#reject(session.userId, failures.count + 1, ip, now)

    await sessions.markSecondFactorVerified({ id: session.id, at: now })
    return success()
  }

  async #accepts(userId: number, dto: SecondFactorCodeInput, ip: string | null, now: Date): Promise<boolean> {
    const { secondFactors, auditLog, digestKey } = this.#deps
    const code = present(dto.code)
    if (dto.isTotp) return (await secondFactors.verifyCode({ userId, code, now })) !== null

    const codeDigest = SecretDigest.hmac(code, { key: digestKey })
    if (!(await secondFactors.consumeBackupCode({ userId, codeDigest, at: now }))) return false

    await auditLog.record({ action: "backup_code.used", actorId: userId, subjectType: "User", subjectId: userId, ip, at: now })
    return true
  }

  async #reject(userId: number, failures: number, ip: string | null, now: Date): Promise<Failure> {
    if (Lockout.isTierReached(failures)) {
      await this.#deps.auditLog.record({
        action: "login.locked",
        actorId: null,
        subjectType: "User",
        subjectId: userId,
        metadata: { kind: VerifySecondFactor.KIND, failures },
        ip,
        at: now,
      })
    }
    return failure("invalid", VerifySecondFactor.INVALID)
  }
}
