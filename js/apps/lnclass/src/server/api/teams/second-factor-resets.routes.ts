import { databaseTransaction } from "@lnclass/db"
import { ResetSecondFactorPolicy } from "@lnclass/domain/identity/policies/reset-second-factor-policy"
import { ResetSecondFactor } from "@lnclass/domain/identity/use-cases/reset-second-factor"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import { secondFactorRepository } from "#server/api/identity/second-factor-repository.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

export default (router: Router): void => {
  router.post("/api/teams/members/:user_public_id/second-factor-reset", team(), async (c) => {
    const result = await new ResetSecondFactor({
      users: new UserRepository(),
      secondFactors: secondFactorRepository(),
      sessions: new SessionRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new ResetSecondFactorPolicy(),
      clock: systemClock,
    }).call({ actor: c.var.actor, targetPublicId: c.req.param("user_public_id") })
    return sendResult(c, result, (member) => ({
      flash: flashOf({ notice: t("teams.second_factor_resets.create.done", { name: member.displayName }) }),
    }))
  })
}
