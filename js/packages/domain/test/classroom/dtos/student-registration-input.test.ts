import { expect, test } from "vitest"
import { type StudentRegistrationFields, StudentRegistrationInput } from "../../../src/classroom/dtos/student-registration-input.ts"
import { PersonNameInput } from "../../../src/identity/dtos/person-name-input.ts"

const build = (changes: StudentRegistrationFields = {}) =>
  new StudentRegistrationInput({
    lastName: " KOUASSI ",
    firstName: "Aya  Marie",
    gender: "female",
    contact: "07 01 02 03 04",
    pin: "2468",
    pinConfirmation: "2468",
    drenaPublicId: "drn-1",
    schoolPublicId: "sch-1",
    levelSlug: "3eme",
    classroomPublicId: "cls-1",
    ...changes,
  })
/** Les codes par champ, sans leurs paramètres. */
const errorsOf = (changes: StudentRegistrationFields) => {
  const input = build(changes)
  if (input.isValid) return {}
  return Object.fromEntries(
    Object.entries(input.errors.toRecord()).map(([field, errors]) => [
      field,
      errors.map((error) => (typeof error === "string" ? error : error.code)),
    ]),
  )
}
const NO_CASCADE = { classroomPublicId: null, schoolPublicId: null, levelSlug: null }

test("IL-01 : une saisie complète est valide, les noms compactés, le numéro normalisé", () => {
  expect(build().isValid).toBe(true)
  expect(build()).toBeInstanceOf(PersonNameInput)
  expect(build()).toMatchObject({
    lastName: "KOUASSI",
    firstName: "Aya Marie",
    contact: "0701020304",
    rawContact: "07 01 02 03 04",
    drenaPublicId: "drn-1",
    schoolPublicId: "sch-1",
    levelSlug: "3eme",
    classroomPublicId: "cls-1",
  })
})

test("IL-20 (IE-03) : la casse et les apostrophes sont gardées, les espaces réduites", () => {
  expect(build({ lastName: "N'GUESSAN", firstName: "Konan  Jean-Baptiste" })).toMatchObject({
    lastName: "N'GUESSAN",
    firstName: "Konan Jean-Baptiste",
  })
})

test.each<[string, StudentRegistrationFields, Record<string, string[]>]>([
  ["prénoms absents", { firstName: "  " }, { first_name: ["blank"] }],
  ["nom absent", { lastName: null }, { last_name: ["blank"] }],
  ["caractère interdit (ADR-0037)", { firstName: "Aya2" }, { first_name: ["invalid"] }],
  ["nom trop long (ADR-0037)", { lastName: "K".repeat(51) }, { last_name: ["too_long"] }],
  ["genre absent", { gender: null }, { gender: ["inclusion"] }],
  ["genre inconnu", { gender: "other" }, { gender: ["inclusion"] }],
  ["l'autre genre", { gender: "male" }, {}],
  ["numéro vide", { contact: "" }, { contact: ["blank"] }],
  ["numéro absent", { contact: null }, { contact: ["blank"] }],
  ["numéro invalide", { contact: "0801020304" }, { contact: ["invalid"] }],
  ["code secret vide", { pin: "", pinConfirmation: "" }, { pin: ["blank"] }],
  ["code secret invalide", { pin: "12a4", pinConfirmation: "12a4" }, { pin: ["invalid"] }],
  ["confirmation différente", { pinConfirmation: "1357" }, { pin_confirmation: ["confirmation"] }],
  [
    "sans lien, seule la classe est exigée ici (IL-01)",
    { classroomPublicId: " ", drenaPublicId: null, schoolPublicId: null, levelSlug: null },
    { classroom_public_id: ["blank"] },
  ],
  ["avec un jeton de lien, aucune classe (IL-08)", { ...NO_CASCADE, linkToken: " 0A1B2C3D4E5F " }, {}],
  ["avec un code de classe, aucune classe (CA-B2)", { ...NO_CASCADE, joinCode: " K7M 4Q2 " }, {}],
  ["avec un code d'une autre forme, refusé plus tard", { classroomPublicId: null, joinCode: "zz" }, {}],
])("%s", (_title, changes, expected) => {
  expect(errorsOf(changes)).toEqual(expected)
})

test("IE-19 : +225 saisi est nettoyé", () => {
  expect(build({ contact: "+225 07 01 02 03 04" }).contact).toBe("0701020304")
})

test.each([
  [" 0A1B2C3D4E5F ", "0a1b2c3d4e5f"],
  ["kfm37", null],
  ["cls-1", null],
  ["0a1b2c3d4e5", null],
  ["0a1b2c3d4e5fa", null],
  ["0a1b2c3d4e5g", null],
  ["", null],
  [null, null],
])("ADR-0085 §4.1 : le jeton de lien %j se lit %j", (raw, expected) => {
  expect(StudentRegistrationInput.normalizeLinkToken(raw)).toBe(expected)
  expect(build({ linkToken: raw }).linkToken).toBe(expected)
})

test("un identifiant hors de l'alphabet public (octet nul) est oublié", () => {
  const changes = { drenaPublicId: "a\0", schoolPublicId: "b\0", levelSlug: "c\0", classroomPublicId: "d\0" }
  expect(build(changes)).toMatchObject({ drenaPublicId: null, schoolPublicId: null, levelSlug: null, classroomPublicId: null })
  expect(errorsOf(changes)).toEqual({ classroom_public_id: ["blank"] })
})

test.each([
  [" K7M 4Q2 ", "k7m4q2"],
  ["K7M-4q2", "k7m4q2"],
  ["  ", null],
  [null, null],
  ["I0O1L!", "i0o1l!"],
  ["a".repeat(300), "a".repeat(12)],
])("CA-B2 : le code de classe %j est gardé %j, coupé, jamais jugé ici", (typed, expected) => {
  expect(build({ joinCode: typed }).joinCode).toBe(expected)
})

test("l'étiquette du lien et le code d'invitation ne sont gardés que dans leur forme connue", () => {
  expect(build({ arrivalSource: "qr", inviteCode: " K7M4 q2zz" })).toMatchObject({ arrivalSource: "qr", inviteCode: "k7m4q2zz" })
  expect(build({ arrivalSource: "sms", inviteCode: "k7m4" })).toMatchObject({ arrivalSource: null, inviteCode: null })
})

test("IL-02, IL-20 : ni rôle ni nom complet dans la saisie", () => {
  // @ts-expect-error attribut inconnu
  expect(build({ role: "team" })).not.toHaveProperty("role")
  // @ts-expect-error attribut inconnu
  expect(build({ fullName: "KOUASSI Aya Marie" })).not.toHaveProperty("fullName")
})
