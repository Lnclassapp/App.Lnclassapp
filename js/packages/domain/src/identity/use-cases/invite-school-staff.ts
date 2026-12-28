import { StaffPosition } from "../../school/entities/staff-position.ts"
import type { SchoolRepositoryPort } from "../../school/ports/school-repository-port.ts"
import type { StaffRepositoryPort } from "../../school/ports/staff-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { SchoolStaffInvitationInput } from "../dtos/school-staff-invitation-input.ts"
import type { Actor } from "../entities/actor.ts"
import { Invitation } from "../entities/invitation.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { InviteSchoolStaffPolicy } from "../policies/invite-school-staff-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { InvitationRepositoryPort } from "../ports/invitation-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import type { Invited } from "./invite-team-member.ts"
import { present } from "./present.ts"

type Dependencies = {
  invitations: InvitationRepositoryPort
  users: UserRepositoryPort
  schools: SchoolRepositoryPort
  staffs: StaffRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: InviteSchoolStaffPolicy
  digestKey: string | Uint8Array
  clock: Clock
}
type Guest = { readonly contact: string; readonly schoolId: number; readonly position: string }

/** L'équipe invite une direction, avec sa fonction, dans un établissement actif (ADR-0065, 0092). */
export class InviteSchoolStaff {
  static readonly KIND = "school_staff"
  static readonly INACTIVE = { school: ["inactive"] }
  static readonly HEAD_TAKEN = { position: ["head_taken"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * → forbidden | not_found (établissement inconnu) | invalid (dont school: ["inactive"]) | conflict (numéro déjà lié à un compte,
   * invitation en cours, chef d'établissement déjà actif { position: ["head_taken"] })
   */
  async call({ actor, dto }: { actor: Actor | null; dto: SchoolStaffInvitationInput }): Promise<Result<Invited>> {
    const { policy, schools, users, transaction, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const school = dto.schoolPublicId === null ? null : await schools.findByPublicId({ publicId: dto.schoolPublicId })
    if (!school) return failure("not_found")
    if (!school.isActive) return failure("invalid", InviteSchoolStaff.INACTIVE)
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const guest = { contact: present(dto.contact), schoolId: school.id, position: present(dto.position) }
    if (await users.findByContact({ contact: guest.contact })) return failure("conflict", { contact: ["taken"] })
    if (await this.#isHeadTaken(guest)) return failure("conflict", InviteSchoolStaff.HEAD_TAKEN)

    const now = clock.now()
    return transaction.call(() => this.#invite(present(actor).userId, guest, now))
  }

  /** L'acceptation le revérifie sous le verrou de l'établissement : un chef peut arriver par le code entre-temps. */
  async #isHeadTaken({ position, schoolId }: Guest): Promise<boolean> {
    return position === StaffPosition.HEAD && this.#deps.staffs.isHeadTaken({ schoolId })
  }

  /** Une invitation expirée, jamais acceptée, occupe encore l'index partiel : révoquée, elle libère le numéro. */
  async #invite(actorId: number, { contact, schoolId, position }: Guest, now: Date): Promise<Result<Invited>> {
    const { KIND } = InviteSchoolStaff
    const { invitations, auditLog, digestKey } = this.#deps
    const token = Invitation.generateToken()
    await invitations.revokeExpired({ kind: KIND, contact, at: now })
    const created = await invitations.create({
      kind: KIND,
      contact,
      teamRole: null,
      schoolId,
      position,
      invitedById: actorId,
      tokenDigest: SecretDigest.hmac(token, { key: digestKey }),
      expiresAt: new Date(now.getTime() + Invitation.TTL),
    })
    if (!created.ok) return created

    const invitation = created.value
    await auditLog.record({
      action: "invitation.sent",
      actorId,
      at: now,
      subjectType: "Invitation",
      subjectId: invitation.id,
      metadata: { kind: KIND, school_id: schoolId, position },
    })
    return success({ invitation, token })
  }
}
