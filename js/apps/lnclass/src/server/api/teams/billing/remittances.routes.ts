import { RemittanceInput } from "@lnclass/domain/billing/dtos/remittance-input"
import { RecordRemittance } from "@lnclass/domain/billing/use-cases/record-remittance"
import { type NewRemittanceModel, RemittanceBody, RemittanceQuery } from "#contracts/teams/billing/remittances.ts"
import { t } from "#i18n/server.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { CashboxQuery } from "#server/infrastructure/billing/queries/cashbox-query.ts"
import { RelayPointRepository } from "#server/infrastructure/billing/repositories/relay-point-repository.ts"
import { RemittanceRepository } from "#server/infrastructure/billing/repositories/remittance-repository.ts"
import { billingDependencies } from "./dependencies.ts"

export default (router: Router): void => {
  router.get("/api/teams/versements/new", team(), async (c) => {
    const { relay_point_public_id = null } = readQuery(c, RemittanceQuery)
    return c.json<NewRemittanceModel>({
      relayPoints: (await new CashboxQuery().relayPoints()).map(({ name, publicId }) => [name, publicId]),
      // « 2026-11-13T12:00 » : maintenant, sans les secondes.
      values: { relay_point_public_id, received_at: new Date().toISOString().slice(0, 16) },
    })
  })

  router.post("/api/teams/versements", team(), async (c) => {
    const body = await readJson(c, RemittanceBody)
    const dto = new RemittanceInput({
      relayPointPublicId: body.relay_point_public_id,
      amountXof: body.amount_xof,
      receivedAt: body.received_at,
      reference: body.reference,
      reason: body.reason,
    })
    const useCase = new RecordRemittance({
      remittances: new RemittanceRepository(),
      relayPoints: new RelayPointRepository(),
      ...billingDependencies(),
    })
    const result = await useCase.call({ actor: c.var.actor, dto })
    // Sans redirection : la fenêtre se ferme et la page en dessous (caisse ou fiche) se relit.
    const flash = { kind: "notice", message: t("teams.billing.remittances.create.recorded") }
    return sendResult(c, result, () => ({ flash }), { input: dto })
  })
}
