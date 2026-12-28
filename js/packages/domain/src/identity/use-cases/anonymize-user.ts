import type { UsageDataEraserPort } from "../../analytics/ports/usage-data-eraser-port.ts"
import type { LearningDataEraserPort } from "../../assessment/ports/learning-data-eraser-port.ts"
import type { MembershipRepositoryPort } from "../../classroom/ports/membership-repository-port.ts"
import type { PushDataEraserPort } from "../../communication/ports/push-data-eraser-port.ts"
import { type CalendarDate, toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { DeletionRequestInput } from "../dtos/deletion-request-input.ts"
import type { Actor } from "../entities/actor.ts"
import { DeletionRequest } from "../entities/deletion-request.ts"
import type { User } from "../entities/user.ts"
import type { DeleteUserPolicy } from "../policies/delete-user-policy.ts"
import type { AuditLogPort } from "../ports/audit-log-port.ts"
import type { DeletionRequestRepositoryPort } from "../ports/deletion-request-repository-port.ts"
import type { InvitationRepositoryPort } from "../ports/invitation-repository-port.ts"
import type { LoginAttemptRepositoryPort } from "../ports/login-attempt-repository-port.ts"
import type { PinRecoveryRepositoryPort } from "../ports/pin-recovery-repository-port.ts"
import type { ProfilePhotoStorePort } from "../ports/profile-photo-store-port.ts"
import type { SecondFactorRepositoryPort } from "../ports/second-factor-repository-port.ts"
import type { SessionRepositoryPort } from "../ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../ports/user-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  users: UserRepositoryPort
  sessions: SessionRepositoryPort
  secondFactors: SecondFactorRepositoryPort
  pinRecoveries: PinRecoveryRepositoryPort
  loginAttempts: LoginAttemptRepositoryPort
  invitations: InvitationRepositoryPort
  memberships: MembershipRepositoryPort
  photos: ProfilePhotoStorePort
  auditLog: AuditLogPort
  learningData: LearningDataEraserPort
  pushData: PushDataEraserPort
  usageData: UsageDataEraserPort
  transaction: TransactionPort
  policy: DeleteUserPolicy
  clock: Clock
  deletionRequests: DeletionRequestRepositoryPort
}

export type Anonymized = { readonly user: User; readonly requestedOn: CalendarDate }

/**
 * L'équipe traite une demande de suppression : compte anonymisé, résultats effacés et demande close en une transaction,
 * demande datée au journal (ADR-0036 §4 et amendement 2).
 */
export class AnonymizeUser {
  static readonly FIRST_NAME = "Compte"
  static readonly LAST_NAME = "supprimé"
  static readonly ALREADY_ANONYMIZED = { base: ["already_anonymized"] }
  static readonly IN_FUTURE = { requested_on: ["in_future"] }

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden | not_found | conflict (déjà anonymisé) | invalid (requested_on) */
  async call({
    actor,
    targetPublicId,
    dto,
  }: {
    actor: Actor | null
    targetPublicId: string
    dto: DeletionRequestInput
  }): Promise<Result<Anonymized>> {
    const target = await this.#deps.users.findByPublicId({ publicId: targetPublicId })
    if (!target) return failure("not_found")

    const allowed = this.#deps.policy.call({ actor, target })
    if (!allowed.ok) return allowed
    if (target.isAnonymized) return failure("conflict", AnonymizeUser.ALREADY_ANONYMIZED)

    const now = this.#deps.clock.now()
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())
    const requestedOn = present(dto.requestedOn)
    if (requestedOn > toCalendarDate(now)) return failure("invalid", AnonymizeUser.IN_FUTURE)

    return this.#deps.transaction.call(() => this.#anonymize(present(actor), target, requestedOn, now))
  }

  /**
   * Les adhésions restent, closes : l'archive de l'établissement. Ses sessions d'exercice, réponses, badges et lacunes sont
   * effacés : il ne compte plus dans aucune statistique. Les tentatives de connexion, qui portent le numéro et l'IP, partent
   * avec lui (le numéro est lu avant d'être effacé). La photo est effacée dans la transaction : un échec plus loin laisse le
   * compte intact, et la demande se rejoue.
   */
  async #anonymize(actor: Actor, target: User, requestedOn: CalendarDate, now: Date): Promise<Result<Anonymized>> {
    const deps = this.#deps
    const userId = target.id
    await deps.photos.remove({ userId })
    await deps.loginAttempts.destroyAllFor({ userId, contact: target.contact })
    await deps.invitations.destroyAllFor({ userId, contact: target.contact })
    await deps.users.anonymize({ userId, firstName: AnonymizeUser.FIRST_NAME, lastName: AnonymizeUser.LAST_NAME, at: now })
    await deps.sessions.destroyAllFor({ userId })
    await deps.secondFactors.reset({ userId })
    await deps.pinRecoveries.destroyAllFor({ userId })
    await deps.memberships.leaveAll({ studentId: userId, at: now })
    await deps.learningData.eraseFor({ studentId: userId })
    await deps.pushData.eraseFor({ userId })
    await deps.usageData.eraseFor({ userId })
    // La demande enregistrée à sa réception, s'il y en a une, est traitée avec le compte.
    await deps.deletionRequests.close({ userId, status: DeletionRequest.PROCESSED, closedById: actor.userId, at: now })
    await deps.auditLog.record({
      action: "user.anonymized",
      actorId: actor.userId,
      at: now,
      subjectType: "User",
      subjectId: userId,
      metadata: { requested_on: requestedOn },
    })
    return success({ user: target, requestedOn })
  }
}
