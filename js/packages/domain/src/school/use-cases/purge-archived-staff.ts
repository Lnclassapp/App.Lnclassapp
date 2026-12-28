import type { UsageDataEraserPort } from "../../analytics/ports/usage-data-eraser-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { InvitationRepositoryPort } from "../../identity/ports/invitation-repository-port.ts"
import type { LoginAttemptRepositoryPort } from "../../identity/ports/login-attempt-repository-port.ts"
import type { PinRecoveryRepositoryPort } from "../../identity/ports/pin-recovery-repository-port.ts"
import type { ProfilePhotoStorePort } from "../../identity/ports/profile-photo-store-port.ts"
import type { SecondFactorRepositoryPort } from "../../identity/ports/second-factor-repository-port.ts"
import type { SessionRepositoryPort } from "../../identity/ports/session-repository-port.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import { AnonymizeUser } from "../../identity/use-cases/anonymize-user.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Staff } from "../entities/staff.ts"
import type { PurgeArchivedStaffPolicy } from "../policies/purge-archived-staff-policy.ts"
import type { StaffRepositoryPort } from "../ports/staff-repository-port.ts"

/** error : la classe de l'exception, jamais son message (aucune donnée personnelle). */
export type PurgeFailure = { readonly userId: number; readonly error: string }
/** Un compte restauré entre la lecture de la liste et son tour n'est ni supprimé ni en échec : il est sauté. */
export type Purged = { readonly deleted: number; readonly failed: readonly PurgeFailure[] }

type Dependencies = {
  staffs: StaffRepositoryPort
  users: UserRepositoryPort
  sessions: SessionRepositoryPort
  photos: ProfilePhotoStorePort
  loginAttempts: LoginAttemptRepositoryPort
  invitations: InvitationRepositoryPort
  secondFactors: SecondFactorRepositoryPort
  pinRecoveries: PinRecoveryRepositoryPort
  usageData: UsageDataEraserPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: PurgeArchivedStaffPolicy
  clock: Clock
}

/** Supprime les comptes de direction archivés depuis plus de 30 jours (ADR-0077 §4.3). */
export class PurgeArchivedStaff {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * at : l'échéance, archivés strictement avant. Un compte en échec n'arrête pas les suivants : sa transaction est annulée, il
   * reste archivé et repasse le lendemain. Refus : forbidden.
   */
  async call({ at, actor = null }: { at: Date; actor?: Actor | null }): Promise<Result<Purged>> {
    const { staffs, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const now = clock.now()
    const failed: PurgeFailure[] = []
    let deleted = 0
    for (const staff of await staffs.archivedBefore({ at })) {
      const outcome = await this.#outcome(staff, at, now)
      if (outcome === "deleted") deleted += 1
      else if (outcome !== "skipped") failed.push(outcome)
    }
    return success({ deleted, failed })
  }

  /** Sous le verrou de l'établissement, le rattachement est relu avant tout effacement. */
  async #outcome(staff: Staff, before: Date, now: Date): Promise<"deleted" | "skipped" | PurgeFailure> {
    const { staffs, transaction } = this.#deps
    const { userId } = staff
    try {
      return await transaction.call(async () => {
        if (!(await staffs.claimForPurge({ userId, before }))) return "skipped"

        await this.#purge(staff, now)
        return "deleted"
      })
    } catch (error) {
      return { userId, error: error instanceof Error ? error.constructor.name : typeof error }
    }
  }

  /**
   * L'ordre d'AnonymizeUser, sans adhésions ni données d'apprentissage, propres aux élèves. Les tentatives de connexion portent
   * le numéro, lu avant d'être effacé.
   */
  async #purge({ userId, schoolId }: Staff, now: Date): Promise<void> {
    const deps = this.#deps
    const user = await deps.users.find({ id: userId })
    if (user === null) throw new Error(`compte introuvable : ${userId}`)
    const { contact } = user
    await deps.photos.remove({ userId })
    await deps.loginAttempts.destroyAllFor({ userId, contact })
    await deps.invitations.destroyAllFor({ userId, contact })
    await deps.users.anonymize({ userId, firstName: AnonymizeUser.FIRST_NAME, lastName: AnonymizeUser.LAST_NAME, at: now })
    await deps.sessions.destroyAllFor({ userId })
    await deps.secondFactors.reset({ userId })
    await deps.pinRecoveries.destroyAllFor({ userId })
    await deps.usageData.eraseFor({ userId })
    await deps.staffs.delete({ userId })
    await deps.auditLog.record({
      action: "school_staff.deleted",
      actorId: null,
      at: now,
      subjectType: "User",
      subjectId: userId,
      metadata: { school_id: schoolId },
    })
  }
}
