import { CardBatchInput } from "@lnclass/domain/billing/dtos/card-batch-input"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import { CreateCardBatch } from "@lnclass/domain/billing/use-cases/create-card-batch"
import { PrintCardBatch } from "@lnclass/domain/billing/use-cases/print-card-batch"
import { CardBatchBody, type CardBatchSheetModel, type NewCardBatchModel } from "#contracts/teams/billing/card-batches.ts"
import { t } from "#i18n/server.ts"
import { cardRepository } from "#server/api/billing/cards.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { RelayPointRepository } from "#server/infrastructure/billing/repositories/relay-point-repository.ts"
import { billingDependencies } from "./dependencies.ts"

export default (router: Router): void => {
  const relayPoints = new RelayPointRepository()

  router.get("/api/teams/points-relais/:relay_point_public_id/lots/new", team(), async (c) => {
    const publicId = c.req.param("relay_point_public_id")
    const relayPoint = await relayPoints.find({ publicId })
    if (relayPoint === null) return notFound(c)
    const { quantity, unitPriceXof } = new CardBatchInput()
    return c.json<NewCardBatchModel>({
      relayPoint: { publicId, name: relayPoint.name ?? "" },
      values: { quantity: String(quantity ?? ""), unit_price_xof: String(unitPriceXof) },
    })
  })

  router.post("/api/teams/points-relais/:relay_point_public_id/lots", team(), async (c) => {
    const relayPointPublicId = c.req.param("relay_point_public_id")
    if ((await relayPoints.find({ publicId: relayPointPublicId })) === null) return notFound(c)
    const { quantity, unit_price_xof: unitPriceXof } = await readJson(c, CardBatchBody)
    const dto = new CardBatchInput({ quantity, unitPriceXof })
    const createBatch = new CreateCardBatch({ cards: cardRepository(), relayPoints, ...billingDependencies() })
    const result = await createBatch.call({ actor: c.var.actor, relayPointPublicId, dto })
    // Après la création, l'équipe arrive sur la planche, prête à imprimer.
    return sendResult(
      c,
      result,
      (batch) =>
        redirectTo(c, `/teams/lots/${batch.publicId}/planche`, {
          notice: t("teams.billing.card_batches.create.created", { count: batch.quantity }),
        }),
      { input: dto },
    )
  })

  // La planche montre les codes : jamais gardée par le navigateur ni un proxy, et chaque affichage est journalisé (jamais un code).
  router.get("/api/teams/lots/:public_id/planche", team(), secret(), async (c) => {
    const printBatch = new PrintCardBatch({ cards: cardRepository(), ...billingDependencies() })
    const result = await printBatch.call({ actor: c.var.actor, batchPublicId: c.req.param("public_id") })
    return sendResult(
      c,
      result,
      (cards): CardBatchSheetModel => ({
        cards: cards.map(({ serialLabel, displayCode, priceXof, validUntil }) => ({
          serialLabel,
          displayCode,
          priceXof,
          validUntil: validUntil ?? Offer.VALID_UNTIL,
        })),
      }),
    )
  })
}
