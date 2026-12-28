import { databaseTransaction } from "@lnclass/db"
import { WithdrawPolicy } from "@lnclass/domain/communication/policies/withdraw-policy"
import { WithdrawMessage } from "@lnclass/domain/communication/use-cases/withdraw-message"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { WithdrawalReply } from "#contracts/communication/message-withdrawals.ts"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"

export default (router: Router): void => {
  router.post("/api/announcements/:public_id/withdrawal", roles("teacher", "school_admin", "team"), async (c) => {
    const result = await withdraw().call({ actor: c.var.actor, publicId: c.req.param("public_id") })
    // Une annonce déjà retirée, archivée ou terminée n'est plus là pour qui modère.
    if (!result.ok && result.code === "conflict") return notFound(c)
    return sendResult(
      c,
      result,
      (): WithdrawalReply => ({ flash: { kind: "notice", message: t("communication.message_withdrawals.create.withdrawn") } }),
    )
  })
}

const withdraw = (): WithdrawMessage =>
  new WithdrawMessage({
    messages: new MessageRepository(),
    auditLog: new AuditLogRepository(),
    transaction: databaseTransaction,
    policy: new WithdrawPolicy(),
    clock: systemClock,
  })
