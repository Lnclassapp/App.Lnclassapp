import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { PushSubscriptionRepositoryPort } from "../../communication/ports/push-subscription-repository-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { PinResetInput } from "../dtos/pin-reset-input.ts"
import { PinRecoveryCode } from "../entities/pin-recovery-code.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { User } from "../entities/user.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { KnownDeviceRepositoryPort } from "../ports/known-device-repository-port.ts"
import type { LoginAttemptRepositoryPort } from "../ports/login-attempt-repository-port.ts"
import type { PinRecoveryRepositoryPort } from "../ports/pin-recovery-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { eventRole } from "./event-role.ts"
import { present } from "./present.ts"

type Dependencies = {
  users: UserRepositoryPort
  pinRecoveries: PinRecoveryRepositoryPort
  sessions: SessionRepositoryPort
  pushSubscriptions: PushSubscriptionRepositoryPort
  loginAttempts: LoginAttemptRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  digestKey: string | Uint8Array
  clock: Clock
  devices: KnownDeviceRepositoryPort
  eventLog: EventLogPort
}

/** Nouveau PIN contre un code de récupération ; ferme toutes les sessions. Pas de policy : le code fait foi (ADR-0028, 0032). */
export class ResetPinWithCode {
  /** Contact inconnu, code absent, révoqué ou faux : le même message. */
  static readonly INVALID = { base: ["invalid_recovery"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → invalid | expired */
  async call({ dto }: { dto: PinResetInput }): Promise<Result> {
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const now = this.#deps.clock.now()
    return this.#deps.transaction.call(() => this.#reset(dto, now))
  }

  async #reset(dto: PinResetInput, now: Date): Promise<Result> {
    const { users, pinRecoveries, digestKey } = this.#deps
    const contact = present(dto.contact)
    const user = await users.findByContact({ contact })
    const recovery = user && (await pinRecoveries.activeFor({ userId: user.id }))
    if (!recovery) return failure("invalid", ResetPinWithCode.INVALID)

    const status = recovery.status({ now })
    if (status === "expired") return failure("expired")
    if (status === "revoked") return failure("invalid", ResetPinWithCode.INVALID)
    if (!SecretDigest.secureCompare(recovery.codeDigest, SecretDigest.hmac(dto.code, { key: digestKey }))) {
      await pinRecoveries.recordFailure({ id: recovery.id, at: now })
      return failure("invalid", ResetPinWithCode.INVALID)
    }

    // Avant toute écriture : un code envoyé deux fois au même instant ne sert qu'une fois.
    const consumed = await pinRecoveries.consume({ id: recovery.id, at: now })
    if (!consumed) return failure("invalid", ResetPinWithCode.INVALID)

    await this.#apply(user, { contact, pin: present(dto.pin), ip: dto.ip }, now)
    return success()
  }

  async #apply(user: User, { contact, pin, ip }: { contact: string; pin: string; ip: string | null }, now: Date): Promise<void> {
    const deps = this.#deps
    const userId = user.id
    await deps.users.updatePin({ userId, pin })
    await deps.pushSubscriptions.deleteForUser({ userId })
    await deps.sessions.destroyAllFor({ userId })
    await deps.devices.revokeAllFor({ userId })
    await deps.loginAttempts.clearFailures({ contact })
    await deps.auditLog.record({ action: "pin.reset", actorId: userId, subjectType: "User", subjectId: userId, ip, at: now })
    await this.#logCompletion(user, now)
  }

  /** Canal seul : ni le code, ni le numéro, ni le PIN. Un échec du journal est déjà signalé par l'adaptateur : le PIN est changé quand même. */
  async #logCompletion(user: User, now: Date): Promise<void> {
    await this.#deps.eventLog.record({
      event: new Event({
        name: "pin_reset_completed",
        userId: user.id,
        role: eventRole(user),
        occurredAt: now,
        dedupKey: `pinok:${user.id}:${toCalendarDate(now)}`,
        properties: { channel: PinRecoveryCode.CHANNEL },
      }),
    })
  }
}
