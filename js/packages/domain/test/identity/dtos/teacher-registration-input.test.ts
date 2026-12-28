import { expect, test } from "vitest"
import { PersonNameInput } from "../../../src/identity/dtos/person-name-input.ts"
import { type TeacherRegistrationFields, TeacherRegistrationInput } from "../../../src/identity/dtos/teacher-registration-input.ts"

// IE-03, IE-05, IE-19 (ADR-0083 §4.4) : l'établissement se choisit dans sa DRENA, ou vient d'un lien d'invitation.
const build = (overrides: TeacherRegistrationFields = {}) =>
  new TeacherRegistrationInput({
    lastName: " KOUASSI ",
    firstName: "Aya  Marie",
    gender: "female",
    contact: "07 01 02 03 04",
    pin: "2468",
    drenaPublicId: "drn-1",
    schoolPublicId: "sch-1",
    materialSlug: "svt",
    ...overrides,
  })

test("une saisie complète est valide, noms resserrés, numéro normalisé", () => {
  expect(build()).toBeInstanceOf(PersonNameInput)
  expect(build()).toMatchObject({
    isValid: true,
    lastName: "KOUASSI",
    firstName: "Aya Marie",
    contact: "0701020304",
    rawContact: "07 01 02 03 04",
  })
  expect(build({ gender: "male" }).isValid).toBe(true)
  expect(build({ contact: "+225 07 01 02 03 04" }).contact).toBe("0701020304")
})

test("IE-03 : la casse et les apostrophes restent, les espaces se réduisent", () => {
  expect(build({ lastName: "N'GUESSAN", firstName: "Konan  Jean-Baptiste" })).toMatchObject({
    lastName: "N'GUESSAN",
    firstName: "Konan Jean-Baptiste",
  })
})

test.each<[string, TeacherRegistrationFields, object]>([
  ["IE-05 : des prénoms absents, sous leur champ", { firstName: "  " }, { first_name: ["blank"] }],
  ["IE-05 : un nom absent, sous son champ", { lastName: null }, { last_name: ["blank"] }],
  ["ADR-0037 : un caractère interdit", { firstName: "Aya2" }, { first_name: ["invalid"] }],
  ["ADR-0037 : un nom trop long", { lastName: "K".repeat(51) }, { last_name: [{ code: "too_long", count: 50 }] }],
  ["un genre absent", { gender: null }, { gender: ["inclusion"] }],
  ["un genre inconnu", { gender: "other" }, { gender: ["inclusion"] }],
  ["IE-19 : un numéro vide", { contact: "" }, { contact: ["blank"] }],
  ["IE-19 : un numéro absent", { contact: null }, { contact: ["blank"] }],
  ["IE-19 : un numéro hors format", { contact: "0801020304" }, { contact: ["invalid"] }],
  ["un PIN absent", { pin: "" }, { pin: ["blank"] }],
  ["un PIN hors format", { pin: "12a4" }, { pin: ["invalid"] }],
  [
    "IE-11 : sans lien, ni DRENA, ni établissement, ni matière",
    { drenaPublicId: " ", schoolPublicId: null, materialSlug: "" },
    { drena_public_id: ["blank"], school_public_id: ["blank"], material_slug: ["blank"] },
  ],
])("refuse %s", (_, overrides, expected) => {
  const input = build(overrides)
  expect(input.isValid).toBe(false)
  expect(input.errors.toRecord()).toEqual(expected)
})

test("ADR-0083 §4.1 : avec un jeton, ni DRENA ni établissement ; le jeton est normalisé", () => {
  expect(build({ drenaPublicId: null, schoolPublicId: null, inviteToken: " 0A1B2C3D4E5F " })).toMatchObject({
    isValid: true,
    inviteToken: "0a1b2c3d4e5f",
  })
  expect(build({ inviteToken: "usr-41" }).inviteToken).toBeNull()
})

test("un identifiant hors de l'alphabet public (octet nul) est oublié", () => {
  const input = build({ drenaPublicId: "a\0", schoolPublicId: "b\0" })
  expect(input).toMatchObject({ isValid: false, drenaPublicId: null, schoolPublicId: null })
  expect(input.errors.has("school_public_id")).toBe(true)
})

test("IE-02, IE-03 : ni nom complet, ni confirmation du PIN, ni code d'établissement, ni parrainage, ni rôle", () => {
  const forged = { fullName: "KOUASSI Aya", pinConfirmation: "2468", schoolCode: "K7M-4QZ", ref: "x", role: "team", nationalCode: "1" }
  for (const attribute of Object.keys(forged)) expect(build(forged as TeacherRegistrationFields)).not.toHaveProperty(attribute)
})
