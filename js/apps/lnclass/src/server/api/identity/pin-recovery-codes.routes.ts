import { databaseTransaction } from "@lnclass/db"
import { IssuePinRecoveryCodePolicy } from "@lnclass/domain/identity/policies/issue-pin-recovery-code-policy"
import { IssuePinRecoveryCode } from "@lnclass/domain/identity/use-cases/issue-pin-recovery-code"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { IssuedPinRecoveryCode } from "#contracts/identity/pin-recovery-codes.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { PinRecoveryRepository } from "#server/infrastructure/identity/repositories/pin-recovery-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

// Par compte émetteur, pas par adresse : une salle des professeurs partage souvent la même adresse IP.
const limit = rateLimit({ to: 10, withinMs: MINUTE_MS, scope: "identity/pin_recovery_codes", by: perAccount })

export default (router: Router): void => {
  // Le code n'est écrit que dans cette réponse, jamais dans le message.
  router.post("/api/accounts/:user_public_id/pin-recovery-codes", roles("team", "teacher"), secret(), limit, async (c) => {
    const result = await new IssuePinRecoveryCode({
      users: new UserRepository(),
      memberships: new MembershipRepository(),
      teachings: new TeachingRepository(),
      pinRecoveries: new PinRecoveryRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new IssuePinRecoveryCodePolicy(),
      digestKey: secretDigestKey(),
      clock: systemClock,
      eventLog: new EventLogRepository(),
    }).call({ actor: c.var.actor, targetPublicId: c.req.param("user_public_id") })
    return sendResult(c, result, ({ user, code, expiresAt }) => {
      const issued: IssuedPinRecoveryCode = {
        name: user.displayName,
        code: (code.match(/\d{4}/g) ?? []).join(" "),
        expiresAt: expiresAt.toISOString(),
      }
      return { ...issued, flash: flashOf({ notice: t("identity.pin_recovery_codes.create.issued") }) }
    })
  })
}
