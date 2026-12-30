import { databaseTransaction } from "@lnclass/db"
import { PinResetInput } from "@lnclass/domain/identity/dtos/pin-reset-input"
import { ResetPinWithCode } from "@lnclass/domain/identity/use-cases/reset-pin-with-code"
import { systemClock } from "@lnclass/domain/shared/clock"
import { PinResetBody } from "#contracts/identity/pin-resets.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { readJson } from "#server/http/body.ts"
import { clientIp } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { SIGN_IN_PATH } from "#server/http/paths.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { formRateLimited, redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import { LoginAttemptRepository } from "#server/infrastructure/identity/repositories/login-attempt-repository.ts"
import { PinRecoveryRepository } from "#server/infrastructure/identity/repositories/pin-recovery-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

const limit = rateLimit({ to: 5, withinMs: MINUTE_MS, scope: "identity/pin_resets", refuse: formRateLimited })

export default (router: Router): void => {
  // Rien à lire : l'écran est un formulaire vide.
  router.get("/api/identity/pin-reset/new", open(), (c) => c.json({}))

  router.post("/api/identity/pin-reset", open(), limit, async (c) => {
    const { contact = null, code = null, pin = null, pin_confirmation: pinConfirmation = null } = await readJson(c, PinResetBody)
    const dto = new PinResetInput({ contact, code, pin, pinConfirmation, ip: clientIp(c) })
    const result = await new ResetPinWithCode({
      users: new UserRepository(),
      pinRecoveries: new PinRecoveryRepository(),
      sessions: new SessionRepository(),
      pushSubscriptions: new PushSubscriptionRepository(),
      loginAttempts: new LoginAttemptRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      digestKey: secretDigestKey(),
      clock: systemClock,
      devices: new KnownDeviceRepository(),
      eventLog: new EventLogRepository(),
    }).call({ dto })
    return sendResult(c, result, () => redirectTo(c, SIGN_IN_PATH, { notice: t("identity.pin_resets.create.pin_changed") }), { input: dto })
  })
}
