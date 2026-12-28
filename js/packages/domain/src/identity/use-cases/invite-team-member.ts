import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { TeamInvitationInput } from "../dtos/team-invitation-input.ts"
import type { Actor } from "../entities/actor.ts"
import { Invitation } from "../entities/invitation.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { InviteTeamPolicy } from "../policies/invite-team-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { InvitationRepositoryPort } from "../ports/invitation-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  invitations: InvitationRepositoryPort
  users: UserRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: InviteTeamPolicy
  digestKey: string | Uint8Array
  clock: Clock
}

/** token : en clair, l'API en fait l'adresse /invitations/<jeton>, montrée une seule fois. */
export type Invited = { readonly invitation: Invitation; readonly token: string }

/** L'équipe invite un collègue par un lien personnel de 72 heures (ADR-0038). */
export class InviteTeamMember {
  static readonly KIND = "team"

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden | invalid | conflict (numéro déjà lié à un compte, invitation en cours) */
  async call({ actor, dto }: { actor: Actor | null; dto: TeamInvitationInput }): Promise<Result<Invited>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const contact = present(dto.contact)
    if (await this.#deps.users.findByContact({ contact })) return failure("conflict", { contact: ["taken"] })

    const now = this.#deps.clock.now()
    return this.#deps.transaction.call(() => this.#invite(present(actor).userId, contact, dto.teamRole, now))
  }

  /** Une invitation expirée, jamais acceptée, occupe encore l'index partiel : révoquée, elle libère le numéro. */
  async #invite(actorId: number, contact: string, teamRole: string | null, now: Date): Promise<Result<Invited>> {
    const { invitations, auditLog, digestKey } = this.#deps
    const token = Invitation.generateToken()
    await invitations.revokeExpired({ kind: InviteTeamMember.KIND, contact, at: now })
    const created = await invitations.create({
      kind: InviteTeamMember.KIND,
      contact,
      teamRole,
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
      metadata: { team_role: teamRole },
    })
    return success({ invitation, token })
  }
}
