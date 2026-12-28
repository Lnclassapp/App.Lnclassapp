import { describe, expect, it } from "vitest"
import { RelayPointInput, type RelayPointInputFields } from "../../../src/billing/dtos/relay-point-input.ts"

const input = (fields: RelayPointInputFields) => {
  const form = new RelayPointInput({ name: "Boutique Awa", location: "Près du marché", phone: "0700000000", ...fields })
  return { form, isValid: form.isValid, errors: form.errors.toRecord() }
}

describe("RelayPointInput", () => {
  it.each(["0700000000", "07.00.00.00.00", "07-00-00-00-00", " 07--0000 0000 ", "07\u00a000 00 00 00"])(
    "dix chiffres s'écrivent par paires : %j",
    (phone) => {
      const { form, isValid } = input({ phone })
      expect([isValid, form.phone]).toEqual([true, "07 00 00 00 00"])
    },
  )

  it.each([null, "", "   "])("un téléphone absent est obligatoire : %j", (phone) => {
    expect(input({ phone }).errors).toEqual({ phone: ["blank"] })
  })

  it.each(["123", "07 00 00 00 0", "07a0000000", "07/00/00/00/00", "٠٧٠٠٠٠٠٠٠٠"])(
    "sans dix chiffres, invalide et tel que saisi : %j",
    (phone) => {
      const { form, errors } = input({ phone })
      expect([errors, form.phone]).toEqual([{ phone: ["invalid"] }, phone])
    },
  )

  it("le nom et le lieu ont une longueur limitée", () => {
    expect(input({ name: "a".repeat(80), location: "b".repeat(120) }).isValid).toBe(true)
    expect(input({ name: "a".repeat(81), location: "b".repeat(121) }).errors).toEqual({
      name: [{ code: "too_long", count: 80 }],
      location: [{ code: "too_long", count: 120 }],
    })
  })

  it.each([
    [undefined, true],
    ["1", true],
    [" ", true],
    ["no", true],
    ["0", false],
    ["false", false],
    ["OFF", false],
    [0, false],
  ])("actif : %j se lit %j", (active, expected) => {
    expect(new RelayPointInput({ active }).active).toBe(expected)
  })

  it("les écoles sont des entiers positifs, une fois chacun", () => {
    expect(new RelayPointInput({ schoolIds: ["4", " 5 ", "", "x", "-1", "0", "1_0", "4", 6, "7.5", "+8", "3\n"] }).schoolIds).toEqual([
      4, 5, 10, 6, 8, 3,
    ])
    expect(new RelayPointInput({ schoolIds: "4" }).schoolIds).toEqual([4])
    expect(new RelayPointInput().schoolIds).toEqual([])
  })
})
