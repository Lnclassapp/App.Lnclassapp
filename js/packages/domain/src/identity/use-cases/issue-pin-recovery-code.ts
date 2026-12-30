import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { MembershipRepositoryPort } from "../../classroom/ports/membership-repository-port.ts"
import type { TeachingRepositoryPort } from "../../classroom/ports/teaching-repository-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Actor } from "../entities/actor.ts"
import { PinRecoveryCode } from "../entities/pin-recovery-code.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { User } from "../entities/user.ts"
import type { IssuePinRecoveryCodePolicy } from "../policies/issue-pin-recovery-code-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { PinRecoveryRepositoryPort } from "../ports/pin-recovery-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { eventRole } from "./event-role.ts"
import { present } from "./present.ts"
import { teachesStudent } from "./taught-student.ts"

type Dependencies = {
  users: UserRepositoryPort
  memberships: MembershipRepositoryPort
  teachings: TeachingRepositoryPort
  pinRecoveries: PinRecoveryRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: IssuePinRecoveryCodePolicy
  digestKey: string | Uint8Array
  clock: Clock
  eventLog: EventLogPort
}

/** code : en clair, montré une seule fois. */
export type Issued = { readonly user: User; readonly code: string; readonly expiresAt: Date }

/** L'enseignant ou l'équipe donne à un compte un code de récupération du PIN, valable 15 minutes (ADR-0032, 0036). */
export class IssuePinRecoveryCode {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Émettre un code révoque le précédent (PinRecoveryRepositoryPort.issue). → forbidden | not_found */
  async call({ actor, targetPublicId }: { actor: Actor | null; targetPublicId: string }): Promise<Result<Issued>> {
    const target = await this.#deps.users.findByPublicId({ publicId: targetPublicId })
    if (!target) return failure("not_found")

    const teachesTarget = await teachesStudent(this.#deps, { actor, target, activeOnly: true })
    const allowed = this.#deps.policy.call({ actor, target, teachesTarget })
    if (!allowed.ok) return allowed

    const now = this.#deps.clock.now()
    return this.#deps.transaction.call(() => this.#issue(present(actor), target, now))
  }

  async #issue(actor: Actor, target: User, now: Date): Promise<Result<Issued>> {
    const { pinRecoveries, auditLog, digestKey } = this.#deps
    const code = PinRecoveryCode.generate()
    const codeDigest = SecretDigest.hmac(code, { key: digestKey })
    const expiresAt = new Date(now.getTime() + PinRecoveryCode.TTL)
    await pinRecoveries.issue({ userId: target.id, issuedById: actor.userId, expiresAt, at: now, codeDigest })
    await auditLog.record({
      action: "pin.recovery_code_issued",
      actorId: actor.userId,
      at: now,
      subjectType: "User",
      subjectId: target.id,
    })
    await this.#logRequest(actor, target, now)
    return success({ user: target, code, expiresAt })
  }

  /**
   * La demande s'écrit sur le compte de celui qui a oublié son PIN, une fois par jour, canal seul, jamais le code ; l'établissement
   * est celui de l'enseignant qui émet, null pour l'équipe. Un échec du journal n'annule rien : l'adaptateur l'a signalé.
   */
  async #logRequest(actor: Actor, target: User, now: Date): Promise<void> {
    await this.#deps.eventLog.record({
      event: new Event({
        name: "pin_reset_requested",
        userId: target.id,
        role: eventRole(target),
        schoolId: actor.isTeacher ? actor.schoolId : null,
        occurredAt: now,
        dedupKey: `pinreq:${target.id}:${toCalendarDate(now)}`,
        properties: { channel: PinRecoveryCode.CHANNEL },
      }),
    })
  }
}
