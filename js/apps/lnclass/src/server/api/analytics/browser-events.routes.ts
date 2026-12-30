import { RecordBrowserEvent } from "@lnclass/domain/analytics/use-cases/record-browser-event"
import { systemClock } from "@lnclass/domain/shared/clock"
import { BrowserEventBody } from "#contracts/analytics/browser-events.ts"
import { readJson } from "#server/http/body.ts"
import { userAgent } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { registrationOrigin } from "#server/http/growth.ts"
import { open } from "#server/http/guards.ts"
import { fromRailsScripts } from "#server/http/rails-pages.ts"
import { MINUTE_MS, perAccountOrIp, rateLimit } from "#server/http/rate-limit.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { PushDeliveryRepository } from "#server/infrastructure/communication/repositories/push-delivery-repository.ts"

const platformOf = (agent: string): "android" | "ios" | "other" =>
  /Android/i.test(agent) ? "android" : /iPhone|iPad|iPod/i.test(agent) ? "ios" : "other"

export default (router: Router): void => {
  // Ouverte : l'installation compte aussi sans compte. Un autre site est déjà refusé par forgeryProtection.
  router.post(
    "/api/analytics/browser-events",
    open(),
    fromRailsScripts({ token: false }),
    rateLimit({ to: 30, withinMs: MINUTE_MS, scope: "analytics/browser_events", by: perAccountOrIp }),
    async (c) => {
      const event = await readJson(c, BrowserEventBody)
      const record = new RecordBrowserEvent({
        eventLog: new EventLogRepository(),
        deliveries: new PushDeliveryRepository(),
        clock: systemClock,
      })
      const result = await record.call({
        ...event,
        actor: c.var.actor,
        platform: platformOf(userAgent(c)),
        visitorId: registrationOrigin(c)?.visitorId ?? null,
      })
      return c.body(null, result.ok ? 204 : 422)
    },
  )
}
