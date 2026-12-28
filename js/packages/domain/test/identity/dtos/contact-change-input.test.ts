import { expect, test } from "vitest"
import { type ContactChangeFields, ContactChangeInput } from "../../../src/identity/dtos/contact-change-input.ts"

const build = (overrides: ContactChangeFields = {}) =>
  new ContactChangeInput({
    currentPin: "2468",
    contact: "07 11 22 33 44",
    contactConfirmation: "0711223344",
    ip: "1.2.3.4",
    userAgent: "Firefox",
    ...overrides,
  })
const errors = (input: ContactChangeInput) => (input.isValid ? {} : input.errors.toRecord())

test("une saisie complète est valide ; les deux numéros sont normalisés, la saisie brute est gardée", () => {
  expect(build()).toMatchObject({
    isValid: true,
    contact: "0711223344",
    contactConfirmation: "0711223344",
    rawContact: "07 11 22 33 44",
    rawContactConfirmation: "0711223344",
  })
})

test.each<[string, ContactChangeInput, object]>([
  ["PIN actuel absent", build({ currentPin: "" }), { current_pin: ["blank"] }],
  ["PIN actuel hors format", build({ currentPin: "12a4" }), { current_pin: ["invalid"] }],
  ["numéro absent", build({ contact: "", contactConfirmation: "" }), { contact: ["blank"] }],
  ["numéro hors format", build({ contact: "0811223344", contactConfirmation: "0811223344" }), { contact: ["invalid"] }],
  ["numéro hors format, sans erreur de confirmation en plus", build({ contact: "0811223344" }), { contact: ["invalid"] }],
  ["rien de saisi", new ContactChangeInput(), { current_pin: ["blank"], contact: ["blank"] }],
  ["même numéro, autre mise en forme", build({ contactConfirmation: "+225 07 11 22 33 44" }), {}],
  ["autre numéro en confirmation", build({ contactConfirmation: "0711223345" }), { contact_confirmation: ["confirmation"] }],
  ["confirmation vide", build({ contactConfirmation: "" }), { contact_confirmation: ["confirmation"] }],
])("%s", (_, input, expected) => {
  expect(errors(input)).toEqual(expected)
})
