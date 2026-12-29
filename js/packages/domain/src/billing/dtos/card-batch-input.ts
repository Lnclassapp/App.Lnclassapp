import { Validated } from "../../identity/validation.ts"
import { isBlank } from "../../shared/natural-key.ts"
import { CardBatch } from "../entities/card-batch.ts"
import { Offer } from "../entities/offer.ts"

type IntegerEntry = string | number | null

/** L'attribut :integer de Rails : « 20,7 » ou « 12abc » se lisent jusqu'au premier signe étranger, « abc » vaut 0, vide vaut null. */
const toInteger = (raw: IntegerEntry): number | null => {
  if (typeof raw === "number") return Math.trunc(raw)
  if (raw === null || isBlank(raw)) return null
  const digits = /^[\t-\r ]*([+-]?\d+(?:_\d+)*)/.exec(raw)?.[1]
  return digits === undefined ? 0 : Number(digits.replaceAll("_", ""))
}

/** Un lot de cartes saisi à l'écran : quantité de 1 à 200, prix de l'offre ou offert (0 F). */
export class CardBatchInput extends Validated {
  static readonly modelKey = "dtos/billing/card_batch_input"
  static readonly PRICES: readonly number[] = [Offer.PRICE_XOF, 0]

  readonly quantity: number | null
  readonly unitPriceXof: number | null

  constructor(input: { quantity?: IntegerEntry | undefined; unitPriceXof?: IntegerEntry | undefined } = {}) {
    super()
    this.quantity = toInteger(input.quantity ?? null)
    this.unitPriceXof = input.unitPriceXof === undefined ? Offer.PRICE_XOF : toInteger(input.unitPriceXof)
  }

  protected validate(): void {
    if (this.quantity === null) this.errors.add("quantity", "not_a_number")
    else if (this.quantity < 1 || this.quantity > CardBatch.MAX_QUANTITY)
      this.errors.add("quantity", { code: "in", count: `1..${CardBatch.MAX_QUANTITY}` })
    if (this.unitPriceXof === null || !CardBatchInput.PRICES.includes(this.unitPriceXof)) this.errors.add("unit_price_xof", "inclusion")
  }
}
