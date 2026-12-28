import { databaseTransaction } from "@lnclass/db"
import { ActivateCardPolicy } from "@lnclass/domain/billing/policies/activate-card-policy"
import { ActivateCard } from "@lnclass/domain/billing/use-cases/activate-card"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Failure } from "@lnclass/domain/shared/result"
import { ActivationBody } from "#contracts/billing/activations.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { forbidden, redirectTo, sendErrors } from "#server/http/responses.ts"
import { takeBillingReturn } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { RelayPointRepository } from "#server/infrastructure/billing/repositories/relay-point-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { cardRepository } from "./cards.ts"
import { subscriptionDate, subscriptionPage } from "./subscription-page.ts"

const TEXTS = "billing.activations.create"

/** Un chemin de l'application seulement : « //site » et « /\site » mèneraient ailleurs. */
const IN_THE_APP = /^\/(?![/\\])/

const refuse = async (c: AppContext, message: string, status: 422 | 429 = 422): Promise<Response> =>
  sendErrors(c, { code: [message] }, status, await subscriptionPage(perAccount(c)))

function messageOf({ code, errors }: Failure): string {
  const fallback = t(`errors.codes.${code}`)
  const key = errors.base?.[0] ?? errors.code?.[0]
  if (typeof key !== "string") return fallback
  return t(`${TEXTS}.errors.${key}`, { date: subscriptionDate(errors.subscribed_until?.[0]), default: fallback })
}

export default (router: Router): void => {
  // Cinq essais par compte : un code ne se devine pas à force d'essayer.
  const limit = rateLimit({
    to: 5,
    withinMs: 10 * MINUTE_MS,
    scope: "billing/activations",
    by: perAccount,
    refuse: (c) => refuse(c, t(`${TEXTS}.errors.rate_limited`), 429),
  })

  router.post("/api/abonnement/activation", roles("student"), limit, async (c) => {
    const { code } = await readJson(c, ActivationBody)
    const activateCard = new ActivateCard({
      cards: cardRepository(),
      schools: new RelayPointRepository(),
      auditLog: new AuditLogRepository(),
      eventLog: new EventLogRepository(),
      transaction: databaseTransaction,
      policy: new ActivateCardPolicy(),
      clock: systemClock,
    })
    const result = await activateCard.call({ actor: c.var.actor, rawCode: typeof code === "string" ? code : "" })
    if (!result.ok) return result.code === "forbidden" ? forbidden(c) : refuse(c, messageOf(result))

    // L'élève bloqué sur un exercice y retourne.
    const kept = takeBillingReturn(c)
    const target = kept !== null && IN_THE_APP.test(kept) ? kept : "/abonnement"
    return redirectTo(c, target, { notice: t(`${TEXTS}.activated`, { date: subscriptionDate(result.value.validUntil) }) })
  })
}
