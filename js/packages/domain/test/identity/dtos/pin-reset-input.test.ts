import { expect, test } from "vitest"
import { type PinResetFields, PinResetInput } from "../../../src/identity/dtos/pin-reset-input.ts"

const build = (overrides: PinResetFields = {}) =>
  new PinResetInput({ contact: "07 01 02 03 04", code: "1234 5678", pin: "2468", pinConfirmation: "2468", ip: "1.2.3.4", ...overrides })

test("une saisie complète est valide et normalisée", () => {
  expect(build()).toMatchObject({ isValid: true, contact: "0701020304", code: "12345678" })
})

test.each<[string, PinResetFields, object]>([
  ["un code de 7 chiffres", { code: "1234567" }, { code: ["invalid"] }],
  ["un code absent", { code: null }, { code: ["blank"] }],
  ["un PIN hors format", { pin: "12a4", pinConfirmation: "12a4" }, { pin: ["invalid"] }],
  ["une confirmation différente", { pinConfirmation: "1357" }, { pin_confirmation: ["confirmation"] }],
  ["un PIN absent", { pin: "" }, { pin: ["blank"], pin_confirmation: ["confirmation"] }],
  ["un contact hors format", { contact: "0801020304" }, { contact: ["blank"] }],
])("refuse %s", (_, overrides, expected) => {
  const input = build(overrides)
  expect(input.isValid).toBe(false)
  expect(input.errors.toRecord()).toEqual(expected)
})
