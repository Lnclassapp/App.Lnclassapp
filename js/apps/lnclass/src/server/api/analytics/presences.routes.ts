import { RecordPresencePolicy } from "@lnclass/domain/analytics/policies/record-presence-policy"
import { RecordPresence } from "@lnclass/domain/analytics/use-cases/record-presence"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { fromRailsScripts } from "#server/http/rails-pages.ts"
import { MINUTE_MS, perAccountOrIp, rateLimit } from "#server/http/rate-limit.ts"
import { PresenceRepository } from "#server/infrastructure/analytics/repositories/presence-repository.ts"

export default (router: Router): void => {
  // Ouverte pour répondre 401 sans adresse : un battement ne renvoie jamais personne à la connexion. Le corps n'est pas lu.
  router.post(
    "/api/analytics/presence",
    open(),
    fromRailsScripts(),
    rateLimit({ to: 3, withinMs: MINUTE_MS, scope: "analytics/presences", by: perAccountOrIp }),
    async (c) => {
      const { actor } = c.var
      if (!actor) return c.body(null, 401)
      const presences = new PresenceRepository()
      await new RecordPresence({ presences, policy: new RecordPresencePolicy(), clock: systemClock }).call({ actor })
      // Même réponse pour tous : l'équipe n'a pas de temps passé, et n'a pas à le savoir.
      return c.body(null, 204)
    },
  )
}
