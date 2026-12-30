import type { PushSubscriptionRepositoryPort } from "../../communication/ports/push-subscription-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { PinChangeInput } from "../dtos/pin-change-input.ts"
import type { Actor } from "../entities/actor.ts"
import type { SessionState } from "../entities/session-state.ts"
import type { User } from "../entities/user.ts"
import type { UpdateSelfPolicy } from "../policies/update-self-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { KnownDeviceRepositoryPort } from "../ports/known-device-repository-port.ts"
import type { LoginAttemptRepositoryPort } from "../ports/login-attempt-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"
import { renewSession } from "./session-renewal.ts"
import { VerifyOwnPin } from "./verify-own-pin.ts"

type Dependencies = {
  users: UserRepositoryPort
  sessions: SessionRepositoryPort
  pushSubscriptions: PushSubscriptionRepositoryPort
  loginAttempts: LoginAttemptRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: UpdateSelfPolicy
  digestKey: string | Uint8Array
  clock: Clock
  devices: KnownDeviceRepositoryPort
}

/** token : le jeton en clair de la nouvelle session, que l'API pose dans le cookie. */
export type PinChanged = { readonly token: string }

/** Change son propre PIN sous PIN actuel ; une nouvelle session remplace toutes les autres (ADR-0025, 0055, 0146). */
export class ChangeOwnPin {
  static readonly UNCHANGED = { pin: ["unchanged"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** user : le compte de l'acteur ; session : celle en cours. → forbidden | invalid | locked { retry_after } */
  async call({
    actor,
    user,
    session,
    dto,
  }: {
    actor: Actor | null
    user: User
    session: SessionState
    dto: PinChangeInput
  }): Promise<Result<PinChanged>> {
    const allowed = this.#deps.policy.call({ actor, target: user })
    if (!allowed.ok) return allowed
    // Une faute de saisie ne coûte pas un essai de PIN : le formulaire est vérifié d'abord.
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const verified = await new VerifyOwnPin(this.#deps).call({ actor, user, pin: present(dto.currentPin), ip: dto.ip })
    if (!verified.ok) return verified
    // Dit seulement une fois le PIN actuel reconnu : avant, le message pourrait être faux.
    if (dto.pin === dto.currentPin) return failure("invalid", ChangeOwnPin.UNCHANGED)

    return this.#deps.transaction.call(() => this.#change(user.id, session, dto, this.#deps.clock.now()))
  }

  async #change(userId: number, session: SessionState, dto: PinChangeInput, now: Date): Promise<Result<PinChanged>> {
    await this.#deps.users.updatePin({ userId, pin: present(dto.pin) })
    const token = await renewSession(this.#deps, { userId, session, origin: dto, now })
    await this.#deps.devices.revokeAllFor({ userId })
    await this.#deps.auditLog.record({
      action: "pin.changed",
      actorId: userId,
      subjectType: "User",
      subjectId: userId,
      ip: dto.ip,
      at: now,
    })
    return success({ token })
  }
}
