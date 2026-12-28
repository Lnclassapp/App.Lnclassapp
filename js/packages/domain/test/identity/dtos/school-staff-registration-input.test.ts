import { expect, test } from "vitest"
import { PersonNameInput } from "../../../src/identity/dtos/person-name-input.ts"
import {
  type SchoolStaffRegistrationFields,
  SchoolStaffRegistrationInput,
} from "../../../src/identity/dtos/school-staff-registration-input.ts"

const build = (overrides: SchoolStaffRegistrationFields = {}) =>
  new SchoolStaffRegistrationInput({
    lastName: " Kouassi ",
    firstName: "Aya  Marie",
    gender: "female",
    contact: "07 01 02 03 04",
    pin: "2468",
    pinConfirmation: "2468",
    schoolCode: "k7m-4QZ",
    position: "secretary",
    ...overrides,
  })

test("une saisie complète est valide, noms, numéro et code normalisés, saisies brutes gardées", () => {
  const input = build({ schoolCode: " k7m 4QZ " })
  expect(input).toBeInstanceOf(PersonNameInput)
  expect(input).toMatchObject({
    isValid: true,
    lastName: "Kouassi",
    firstName: "Aya Marie",
    contact: "0701020304",
    rawContact: "07 01 02 03 04",
    schoolCode: "k7m4qz",
    rawSchoolCode: " k7m 4QZ ",
  })
  expect(build({ position: "head" }).isValid).toBe(true)
})

test.each<[string, SchoolStaffRegistrationFields, object]>([
  ["ED-10 : une fonction absente", { position: null }, { position: ["blank"] }],
  ["ED-10 : une fonction vide", { position: "" }, { position: ["blank"] }],
  ["ED-10 : une fonction forgée, dite comme un oubli", { position: "principal" }, { position: ["blank"] }],
  ["un nom absent", { lastName: "" }, { last_name: ["blank"] }],
  ["un genre inconnu", { gender: "other" }, { gender: ["inclusion"] }],
  ["un numéro absent", { contact: "" }, { contact: ["blank"] }],
  ["un numéro hors format", { contact: "0801020304" }, { contact: ["invalid"] }],
  ["un PIN absent", { pin: "", pinConfirmation: "" }, { pin: ["blank"] }],
  ["un PIN hors format", { pin: "12a4", pinConfirmation: "12a4" }, { pin: ["invalid"] }],
  ["une confirmation différente", { pinConfirmation: "1357" }, { pin_confirmation: ["confirmation"] }],
  ["un code absent", { schoolCode: " " }, { school_code: ["blank"] }],
  ["un code mal formé", { schoolCode: "k7m4q" }, { school_code: ["invalid"] }],
  ["un ancien code de classe", { schoolCode: "KFM 37" }, { school_code: ["invalid"] }],
])("refuse %s", (_, overrides, expected) => {
  const input = build(overrides)
  expect(input.isValid).toBe(false)
  expect(input.errors.toRecord()).toEqual(expected)
})

test("n'a ni rôle ni matière", () => {
  const forged = { role: "team", teamRole: "admin", materialSlug: "svt", ref: "x" }
  for (const attribute of Object.keys(forged)) expect(build(forged as SchoolStaffRegistrationFields)).not.toHaveProperty(attribute)
})
