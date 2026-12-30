import { databaseTransaction } from "@lnclass/db"
import { Staff } from "@lnclass/domain/school/entities/staff"
import { PurgeArchivedStaffPolicy } from "@lnclass/domain/school/policies/purge-archived-staff-policy"
import { PurgeArchivedStaff } from "@lnclass/domain/school/use-cases/purge-archived-staff"
import { systemClock } from "@lnclass/domain/shared/clock"
import { activeRecordEncryption } from "@lnclass/rails-compat"
import { config } from "#server/config.ts"
import { log } from "#server/http/log.ts"
import { UsageDataEraser } from "#server/infrastructure/analytics/repositories/usage-data-eraser.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { InvitationRepository } from "#server/infrastructure/identity/repositories/invitation-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { PinRecoveryRepository } from "#server/infrastructure/identity/repositories/pin-recovery-repository.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { SecondFactorRepository } from "#server/infrastructure/identity/repositories/second-factor-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { StaffRepository } from "#server/infrastructure/school/repositories/staff-repository.ts"
import { defineJob } from "#server/jobs/runner.ts"

const RETENTION_MS = Staff.RETENTION_DAYS * 86_400_000

/** Supprime chaque nuit les comptes de direction archivés depuis 30 jours (ADR-0077 §4.5). */
export default defineJob({
  name: "school/purge_archived_staff",
  cron: "0 4 * * *",
  async perform() {
    const result = await new PurgeArchivedStaff({
      staffs: new StaffRepository(),
      users: new UserRepository(),
      sessions: new SessionRepository(),
      photos: new ProfilePhotoStore(),
      loginAttempts: new LoginAttemptRepository(),
      invitations: new InvitationRepository(),
      secondFactors: new SecondFactorRepository({
        cipher: activeRecordEncryption(config().encryption).randomized,
        environment: config().deployment || config().environment,
      }),
      pinRecoveries: new PinRecoveryRepository(),
      usageData: new UsageDataEraser(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new PurgeArchivedStaffPolicy(),
      clock: systemClock,
    }).call({ at: new Date(systemClock.now().getTime() - RETENTION_MS) })
    if (!result.ok) throw new Error(`PurgeArchivedStaff : ${result.code}`)
    // Le nombre supprimé est journalisé, zéro compris : une purge muette ne se distingue pas d'une purge qui ne tourne pas.
    // Un compte en échec est signalé par son numéro et la classe de son exception, et repasse la nuit suivante.
    const { deleted, failed } = result.value
    log.info("archived_staff_deleted", { count: deleted })
    for (const { userId, error } of failed) log.error("archived_staff_not_deleted", { user_id: userId, error })
    if (failed.length > 0) log.error("archived_staff_failures", { count: failed.length })
    return deleted
  },
})
