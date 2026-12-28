import { describe, expect, it } from "vitest"
import { CardBatchInput } from "../../../src/billing/dtos/card-batch-input.ts"

const read = (quantity: string | number | null, unitPriceXof?: string | number | null) => {
  const form = new CardBatchInput({ quantity, unitPriceXof })
  return [form.quantity, form.unitPriceXof, form.isValid, form.errors.toRecord()]
}
const OUTSIDE = { quantity: [{ code: "in", count: "1..200" }] }

// Valeurs relevées sur le DTO de Rails (attribut :integer).
describe("CardBatchInput", () => {
  it.each([
    ["20", 20],
    ["20.7", 20],
    ["12abc", 12],
    [" 20 ", 20],
    ["+5", 5],
    ["200", 200],
    [20.9, 20],
    ["2e1", 2],
  ])("une quantité %j se lit %j", (typed, quantity) => {
    expect(read(typed)).toEqual([quantity, 10_000, true, {}])
  })

  it.each([
    ["0", 0],
    ["abc", 0],
    ["1_000", 1000],
    ["201", 201],
    ["-1", -1],
  ])("la quantité va de 1 à 200 : %j est refusée", (typed, quantity) => {
    expect(read(typed)).toEqual([quantity, 10_000, false, OUTSIDE])
  })

  it.each([null, "", " "])("une quantité absente n'est pas un nombre : %j", (typed) => {
    expect(read(typed)).toEqual([null, 10_000, false, { quantity: ["not_a_number"] }])
  })

  it.each([
    ["10000", 10_000, true],
    ["0", 0, true],
    ["500", 500, false],
    ["", null, false],
    [null, null, false],
  ])("le prix est celui de l'offre ou offert : %j", (typed, price, isValid) => {
    expect(read(1, typed)).toEqual([1, price, isValid, isValid ? {} : { unit_price_xof: ["inclusion"] }])
  })
})
