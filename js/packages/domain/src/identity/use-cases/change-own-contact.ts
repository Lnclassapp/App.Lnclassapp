import type { PushSubscriptionRepositoryPort } from "../../communication/ports/push-subscription-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ContactChangeInput } from "../dtos/contact-change-input.ts"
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
export type ContactChanged = { readonly token: string }

/** Change son propre numéro sous PIN actuel ; ferme les autres sessions et renouvelle la sienne (ADR-0055, 0146). */
export class ChangeOwnContact {
  static readonly UNCHANGED = { contact: ["unchanged"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** user : le compte de l'acteur ; session : celle en cours. → forbidden | invalid | locked | conflict */
  async call({
    actor,
    user,
    session,
    dto,
  }: {
    actor: Actor | null
    user: User
    session: SessionState
    dto: ContactChangeInput
  }): Promise<Result<ContactChanged>> {
    const allowed = this.#deps.policy.call({ actor, target: user })
    if (!allowed.ok) return allowed
    // Une faute de saisie ne coûte pas un essai de PIN : le formulaire est vérifié d'abord.
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())
    if (dto.contact === user.contact) return failure("invalid", ChangeOwnContact.UNCHANGED)

    const verified = await new VerifyOwnPin(this.#deps).call({ actor, user, pin: present(dto.currentPin), ip: dto.ip })
    if (!verified.ok) return verified

    return this.#deps.transaction.call(() => this.#change(user, session, dto, this.#deps.clock.now()))
  }

  /** Un numéro pris rend conflict sans rien écrire ; le message affiché reste neutre (ADR-0055). */
  async #change(user: User, session: SessionState, dto: ContactChangeInput, now: Date): Promise<Result<ContactChanged>> {
    const userId = user.id
    const contact = present(dto.contact)
    const changed = await this.#deps.users.updateContact({ userId, contact })
    if (!changed.ok) return changed

    const token = await renewSession(this.#deps, { userId, session, origin: dto, now })
    await this.#deps.devices.revokeAllFor({ userId })
    await this.#deps.auditLog.record({
      action: "contact.changed",
      actorId: userId,
      subjectType: "User",
      subjectId: userId,
      metadata: { from: mask(present(user.contact)), to: mask(contact) },
      ip: dto.ip,
      at: now,
    })
    return success({ token })
  }
}

/** Seuls les deux derniers chiffres restent lisibles dans le journal. */
const mask = (contact: string): string => contact.replace(/\d(?=\d{2})/g, "*")
