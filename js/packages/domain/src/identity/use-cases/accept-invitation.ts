import type { StaffRepositoryPort } from "../../school/ports/staff-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { InvitationAcceptanceInput } from "../dtos/invitation-acceptance-input.ts"
import type { Invitation } from "../entities/invitation.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import { User } from "../entities/user.ts"
import type { AuditLogPort, AuditMetadata } from "../ports/audit-log-port.ts"
import type { InvitationRepositoryPort } from "../ports/invitation-repository-port.ts"
import type { RegistrationRepositoryPort } from "../ports/registration-repository-port.ts"
import { Aborted, abortable } from "./aborted.ts"
import { present } from "./present.ts"

type Dependencies = {
  invitations: InvitationRepositoryPort
  registrations: RegistrationRepositoryPort
  staffs: StaffRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  digestKey: string | Uint8Array
  clock: Clock
}

/**
 * Le lien d'invitation crée un compte, une seule fois : équipe, ou direction rattachée à son seul établissement, dans la
 * même transaction. Pas de policy : le visiteur n'a que le lien (ADR-0028).
 */
export class AcceptInvitation {
  /** Type d'invitation → rôle du compte créé (ADR-0038, 0065). */
  static readonly ROLES = { team: "team", school_staff: "school_admin" } as const
  static readonly CONTACT_TAKEN = { base: ["contact_taken"] }
  /** Un chef d'établissement est arrivé par le code entre l'invitation et son acceptation (ADR-0092 §4.3). */
  static readonly HEAD_TAKEN = { base: ["head_taken"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Avant d'afficher le formulaire. → not_found | expired (expirée, acceptée ou révoquée) */
  async check({ token }: { token: string }): Promise<Result<Invitation>> {
    const { invitations, digestKey, clock } = this.#deps
    const invitation = await invitations.findByTokenDigest({ tokenDigest: SecretDigest.hmac(token, { key: digestKey }) })
    if (!invitation) return failure("not_found")
    if (invitation.status({ now: clock.now() }) !== "pending") return failure("expired")

    return success(invitation)
  }

  /**
   * Le lien périmé l'emporte sur un formulaire invalide. → conflict : numéro devenu un compte entre-temps, ou chef
   * d'établissement devenu actif entre-temps pour une invitation de chef.
   */
  async call({ token, dto }: { token: string; dto: InvitationAcceptanceInput }): Promise<Result<User>> {
    const checked = await this.check({ token })
    if (!checked.ok) return checked
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    return abortable(() => this.#deps.transaction.call(() => this.#accept(checked.value, dto, this.#deps.clock.now())))
  }

  async #accept(invitation: Invitation, dto: InvitationAcceptanceInput, now: Date): Promise<Result<User>> {
    const created = await this.#deps.registrations.createFromInvitation({
      user: this.#userFrom(invitation, dto),
      pin: present(dto.pin),
      invitationId: invitation.id,
      at: now,
    })
    if (!created.ok) return failure("conflict", AcceptInvitation.CONTACT_TAKEN)

    const user = created.value
    await this.#attachStaff(invitation, user, now)
    await this.#deps.invitations.markAccepted({ id: invitation.id, userId: user.id, at: now })
    await this.#deps.auditLog.record({
      action: "invitation.accepted",
      actorId: user.id,
      at: now,
      subjectType: "Invitation",
      subjectId: invitation.id,
      metadata: this.#metadata(invitation),
    })
    return success(user)
  }

  /** La fonction choisie par l'équipe (invitations.position) devient celle du rattachement (ADR-0092 §4.2). */
  async #attachStaff(invitation: Invitation, user: User, now: Date): Promise<void> {
    if (invitation.kind !== "school_staff") return

    const outcome = await this.#deps.staffs.attach({
      userId: user.id,
      schoolId: present(invitation.schoolId),
      invitedById: invitation.invitedById,
      position: present(invitation.position),
      at: now,
    })
    if (outcome === "head_taken") throw new Aborted(failure("conflict", AcceptInvitation.HEAD_TAKEN))
    if (outcome !== "attached") throw new Error(`unexpected outcome from attach: ${outcome}`)
  }

  #metadata({ kind, teamRole, schoolId, position }: Invitation): AuditMetadata {
    return kind === "team" ? { team_role: teamRole } : { kind, school_id: schoolId, position }
  }

  #userFrom(invitation: Invitation, dto: InvitationAcceptanceInput): User {
    return new User({
      lastName: dto.lastName,
      firstName: dto.firstName,
      contact: invitation.contact,
      gender: dto.gender,
      role: AcceptInvitation.ROLES[invitation.kind],
      teamRole: invitation.teamRole,
    })
  }
}
