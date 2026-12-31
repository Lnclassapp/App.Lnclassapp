import { PushSubscriptionPolicy } from "@lnclass/domain/communication/policies/push-subscription-policy"
import { RegisterPushSubscription } from "@lnclass/domain/communication/use-cases/register-push-subscription"
import { PushSubscriptionBody } from "#contracts/communication/push-subscriptions.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { fromRailsScripts } from "#server/http/rails-pages.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { sendResult } from "#server/http/responses.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

const isKeys = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null

export default (router: Router): void => {
  router.post(
    "/api/push_subscriptions",
    roles("student", "teacher"),
    fromRailsScripts(),
    // Un navigateur s'abonne une fois : 10 enregistrements par minute et par compte suffisent.
    rateLimit({ to: 10, withinMs: MINUTE_MS, scope: "communication/push_subscriptions", by: perAccount }),
    async (c) => {
      const { endpoint, keys } = await readJson(c, PushSubscriptionBody)
      const { p256dh, auth } = isKeys(keys) ? keys : {}
      const result = await new RegisterPushSubscription({
        users: new UserRepository(),
        subscriptions: new PushSubscriptionRepository(),
        policy: new PushSubscriptionPolicy(),
      }).call({ actor: c.var.actor, sessionId: c.var.session.id, endpoint, p256dh, auth })
      if (!result.ok && result.code === "invalid") return c.json({ errors: result.errors }, 422)
      return sendResult(c, result, () => c.body(null, 201))
    },
  )
}
