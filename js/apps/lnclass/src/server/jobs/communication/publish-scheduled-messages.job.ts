import { databaseTransaction } from "@lnclass/db"
import { PublishPolicy } from "@lnclass/domain/communication/policies/publish-policy"
import { PublishScheduledMessages } from "@lnclass/domain/communication/use-cases/publish-scheduled-messages"
import { systemClock } from "@lnclass/domain/shared/clock"
import { config } from "#server/config.ts"
import { log } from "#server/http/log.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { PushPass } from "#server/infrastructure/communication/gateways/push-pass.ts"
import { AttachmentStore } from "#server/infrastructure/communication/repositories/attachment-store.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { defineJob, enqueue } from "#server/jobs/runner.ts"

/** Publie les annonces programmées dont l'heure est venue, à cinq minutes près. */
export default defineJob({
  name: "communication/publish_scheduled_messages",
  cron: "*/5 * * * *",
  async perform() {
    const { value: published } = await new PublishScheduledMessages({
      messages: new MessageRepository(),
      users: new UserRepository(),
      teachings: new TeachingRepository(),
      policy: new PublishPolicy(),
      teacherFlag: () => config().pilotFlags.teacherAnnouncementsEnabled,
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      clock: systemClock,
      pushPass: new PushPass({ enqueue: () => enqueue("communication/deliver_push_notifications"), errorReporter }),
      eventLog: new EventLogRepository(),
      attachments: new AttachmentStore(),
      reporter: errorReporter,
      logger: { warn: (message) => log.warn("scheduled_messages", { message }) },
    }).call()
    // Zéro compris : un passage muet ne se distingue pas d'un passage qui ne tourne pas.
    log.info("scheduled_messages", { published })
    return published
  },
})
