import { z } from "zod"
import { sentText, someField } from "../some-field.ts"

export type NewCardBatchModel = {
  relayPoint: { publicId: string; name: string }
  values: { quantity: string; unit_price_xof: string }
}
/** Une carte de la planche ; son prix et sa validité sont figés sur elle. */
export type PrintedCardModel = { serialLabel: string; displayCode: string; priceXof: number; validUntil: string }
export type CardBatchSheetModel = { cards: PrintedCardModel[] }

export const CardBatchBody = someField(z.object({ quantity: sentText, unit_price_xof: sentText }))
