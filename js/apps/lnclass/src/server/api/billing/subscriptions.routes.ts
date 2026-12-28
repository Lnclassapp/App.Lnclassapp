import type { SubscriptionModel } from "#contracts/billing/subscriptions.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { subscriptionPage } from "./subscription-page.ts"

export default (router: Router): void => {
  router.get("/api/abonnement", roles("student"), async (c) => c.json<SubscriptionModel>(await subscriptionPage(c.var.actor.userId)))
}
