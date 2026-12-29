import { SecondFactorCodeInput } from "@lnclass/domain/identity/dtos/second-factor-code-input"
import { SecondFactorPolicy } from "@lnclass/domain/identity/policies/second-factor-policy"
import { VerifySecondFactor } from "@lnclass/domain/identity/use-cases/verify-second-factor"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { MiddlewareHandler } from "hono"
import { SecondFactorBody, type SecondFactorModel } from "#contracts/identity/second-factors.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { redirectToHome, rememberDeviceAccount } from "#server/http/authentication.ts"
import { queryParam, readJson } from "#server/http/body.ts"
import { clientIp } from "#server/http/client.ts"
import type { AppEnv, Router } from "#server/http/env.ts"
import { sessionOnly } from "#server/http/guards.ts"
import { HOME_PATHS, SECOND_FACTOR_ENROLLMENT_PATH } from "#server/http/paths.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { formRateLimited, redirectTo, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { secondFactorRepository } from "./second-factor-repository.ts"

/** Déjà vérifié (ou compte hors équipe) : l'accueil ; pas encore activé : l'activation. Avant la limite de débit, comme en Rails. */
const leaveWhenNotExpected: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.var.actor) return redirectToHome(c)
  if (!c.var.session?.secondFactorConfirmed) return redirectTo(c, SECOND_FACTOR_ENROLLMENT_PATH)
  return next()
}

const limit = rateLimit({ to: 5, withinMs: MINUTE_MS, scope: "identity/second_factors", refuse: formRateLimited })

export default (router: Router): void => {
  router.get("/api/identity/second-factor/new", sessionOnly(), leaveWhenNotExpected, (c) =>
    c.json({ backup: queryParam(c, "backup") === "1" } satisfies SecondFactorModel),
  )

  router.post("/api/identity/second-factor", sessionOnly(), leaveWhenNotExpected, limit, async (c) => {
    const { code = null } = await readJson(c, SecondFactorBody)
    const dto = new SecondFactorCodeInput({ code })
    const result = await new VerifySecondFactor({
      users: new UserRepository(),
      secondFactors: secondFactorRepository(),
      sessions: new SessionRepository(),
      loginAttempts: new LoginAttemptRepository(),
      auditLog: new AuditLogRepository(),
      policy: new SecondFactorPolicy(),
      digestKey: secretDigestKey(),
      clock: systemClock,
    }).call({ session: c.var.session, dto, ip: clientIp(c) })
    const verified = async () => {
      await rememberDeviceAccount(c)
      return redirectTo(c, HOME_PATHS.team_home, { notice: t("identity.second_factors.create.verified") })
    }
    return sendResult(c, result, verified, { input: dto })
  })
}
