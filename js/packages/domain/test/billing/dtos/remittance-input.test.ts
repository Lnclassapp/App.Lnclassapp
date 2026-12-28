import { describe, expect, it } from "vitest"
import { RemittanceInput, type RemittanceInputFields } from "../../../src/billing/dtos/remittance-input.ts"
import { fixedClock } from "../../../src/shared/clock.ts"

const clock = fixedClock("2026-11-07T12:00:00Z")
const form = (fields: RemittanceInputFields = {}) =>
  new RemittanceInput({ relayPointPublicId: "pt-awa", amountXof: "10000", ...fields }, clock)
const errors = (fields: RemittanceInputFields = {}) => {
  const input = form(fields)
  return input.isValid ? {} : input.errors.toRecord()
}

describe("RemittanceInput", () => {
  it("une saisie simple est valide", () => {
    expect(errors()).toEqual({})
  })

  it.each(["2099-01-01T10:00", "2026-11-09T10:00"])("une réception à plus d'un jour dans le futur est refusée : %s", (receivedAt) => {
    expect(errors({ receivedAt })).toEqual({ received_at: ["in_the_future"] })
  })

  it.each(["2026-11-01T10:00", "2026-11-08T11:00"])("une date passée, ou jusqu'à un jour d'avance, est acceptée : %s", (receivedAt) => {
    expect(errors({ receivedAt })).toEqual({})
  })

  it.each([
    ["1".repeat(20), "too_large"],
    ["9999999999", "too_large"],
    ["0000000010", "too_large"],
    ["12,5", "not_an_integer"],
    ["abc", "not_an_integer"],
    ["+5", "not_an_integer"],
    ["--5", "not_an_integer"],
    [" ", "blank"],
    [null, "blank"],
  ])("un montant %j est refusé : %s", (amountXof, code) => {
    const input = form({ amountXof })
    expect([input.isValid, input.amount, input.errors.toRecord()]).toEqual([false, null, { amount_xof: [code] }])
  })

  it.each(["0", "-0"])("un montant nul est refusé : %s", (amountXof) => {
    expect(form({ amountXof }).amount).toBe(0)
    expect(errors({ amountXof })).toEqual({ amount_xof: [{ code: "other_than", count: 0 }] })
  })

  it.each([
    ["999999999", 999_999_999],
    ["1\u00a0000", 1000],
    ["1\n", 1],
    ["−10 000", -10_000],
    ["-1", -1],
    [10_000, 10_000],
  ])("un montant %j vaut %d F", (amountXof, amount) => {
    const input = form({ amountXof, reason: "erreur" })
    expect([input.isValid, input.amount, input.isCorrection]).toEqual([true, amount, amount < 0])
  })

  it("un montant négatif demande un motif", () => {
    expect(errors({ amountXof: "-1" })).toEqual({ reason: ["blank"] })
  })

  it("la référence et le motif ont une longueur limitée", () => {
    expect(errors({ reference: "x".repeat(60), reason: "x".repeat(200) })).toEqual({})
    expect(errors({ reference: "x".repeat(61), reason: "x".repeat(201) })).toEqual({
      reference: [{ code: "too_long", count: 60 }],
      reason: [{ code: "too_long", count: 200 }],
    })
  })

  // Valeurs relevées sur le DTO de Rails (attribut :datetime, Africa/Abidjan).
  it.each([
    ["2026-11-01T10:00", "2026-11-01T10:00:00.000Z"],
    ["2026-11-01 10:00:30", "2026-11-01T10:00:30.000Z"],
    ["  2026-11-01T10:00 ", "2026-11-01T10:00:00.000Z"],
    ["2026-11-01", "2026-11-01T00:00:00.000Z"],
    ["2026-11-1T9:05", "2026-11-01T09:05:00.000Z"],
    ["2026-11-01T10:00:00 UTC", "2026-11-01T10:00:00.000Z"],
    ["2026-11-01T10:00:00.123+02:00", "2026-11-01T08:00:00.123Z"],
    ["2026-11-01T10:00+0100", "2026-11-01T09:00:00.000Z"],
    ["2026-02-30T10:00", "2026-03-02T10:00:00.000Z"],
    ["2026-11-01T24:00", "2026-11-02T00:00:00.000Z"],
    ["2026-11-01T10:00:60", "2026-11-01T10:01:00.000Z"],
  ])("la date %j se lit %s", (receivedAt, expected) => {
    expect(form({ receivedAt }).receivedAt?.toISOString()).toBe(expected)
    expect(errors({ receivedAt })).toEqual({})
  })

  it.each([
    "2026-02-32T10:00",
    "2026-13-01T10:00",
    "31/13/2026",
    "2026-11-01T25:00",
    "2026-11-01T10:61",
    "2026-11-01T24:30",
    "x",
    "2026-11",
  ])("une date illisible est invalide : %s", (receivedAt) => {
    expect(errors({ receivedAt })).toEqual({ received_at: ["invalid"] })
  })

  it.each([null, "", "   "])("une date absente reste permise : %j", (receivedAt) => {
    expect([form({ receivedAt }).receivedAt, errors({ receivedAt })]).toEqual([null, {}])
  })
})
