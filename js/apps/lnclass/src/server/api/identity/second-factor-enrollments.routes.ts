import { databaseTransaction } from "@lnclass/db"
import { SecondFactorCodeInput } from "@lnclass/domain/identity/dtos/second-factor-code-input"
import { SecondFactorPolicy } from "@lnclass/domain/identity/policies/second-factor-policy"
import { BeginSecondFactorEnrollment } from "@lnclass/domain/identity/use-cases/begin-second-factor-enrollment"
import { ConfirmSecondFactorEnrollment } from "@lnclass/domain/identity/use-cases/confirm-second-factor-enrollment"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { MiddlewareHandler } from "hono"
import {
  type BackupCodesModel,
  SecondFactorEnrollmentBody,
  type SecondFactorEnrollmentModel,
} from "#contracts/identity/second-factor-enrollments.ts"
import { secretDigestKey } from "#server/config.ts"
import { redirectToHome } from "#server/http/authentication.ts"
import { readJson } from "#server/http/body.ts"
import type { AppEnv, Router } from "#server/http/env.ts"
import { sessionOnly } from "#server/http/guards.ts"
import { SECOND_FACTOR_PATH } from "#server/http/paths.ts"
import { secret } from "#server/http/protection.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { qrDrawing } from "#web/lib/qr-drawing.ts"
import { secondFactorRepository } from "./second-factor-repository.ts"

const leaveWhenEnrolled: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.var.actor) return redirectToHome(c)
  if (c.var.session?.secondFactorConfirmed) return redirectTo(c, SECOND_FACTOR_PATH)
  return next()
}

export default (router: Router): void => {
  router.get("/api/identity/second-factor/enrollment/new", sessionOnly(), secret(), leaveWhenEnrolled, async (c) => {
    const result = await new BeginSecondFactorEnrollment({
      users: new UserRepository(),
      secondFactors: secondFactorRepository(),
      policy: new SecondFactorPolicy(),
    }).call({ session: c.var.session })
    return sendResult(
      c,
      result,
      (enrollment): SecondFactorEnrollmentModel => ({
        secret: enrollment.secret,
        qr: qrDrawing(enrollment.provisioningUri),
      }),
    )
  })

  // Les codes ne passent ni par un message ni par la session : ils ne sont écrits que dans cette réponse.
  router.post("/api/identity/second-factor/enrollment", sessionOnly(), secret(), leaveWhenEnrolled, async (c) => {
    const { code } = await readJson(c, SecondFactorEnrollmentBody)
    const dto = new SecondFactorCodeInput({ code: code ?? null })
    const result = await new ConfirmSecondFactorEnrollment({
      secondFactors: secondFactorRepository(),
      sessions: new SessionRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new SecondFactorPolicy(),
      digestKey: secretDigestKey(),
      clock: systemClock,
    }).call({ session: c.var.session, dto })
    return sendResult(c, result, (backupCodes): BackupCodesModel => ({ backupCodes, date: toCalendarDate(systemClock.now()) }), {
      input: dto,
    })
  })
}
