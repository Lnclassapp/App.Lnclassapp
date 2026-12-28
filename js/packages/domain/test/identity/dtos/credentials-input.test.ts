import { expect, test } from "vitest"
import { CredentialsInput } from "../../../src/identity/dtos/credentials-input.ts"
import { User } from "../../../src/identity/entities/user.ts"

const build = (overrides: ConstructorParameters<typeof CredentialsInput>[0] = {}) =>
  new CredentialsInput({ contact: "0701020304", pin: "2468", ...overrides })
const errors = (input: CredentialsInput) => (input.isValid ? {} : input.errors.toRecord())

test("normalise le contact et valide le PIN", () => {
  expect(build({ contact: "+225 07 01 02 03 04", ip: "1.2.3.4", userAgent: "UA" })).toMatchObject({
    isValid: true,
    contact: "0701020304",
    attemptKey: "0701020304",
    rawContact: "+225 07 01 02 03 04",
  })
})

test("un contact invalide devient absent, et garde sa forme brute pour le journal", () => {
  const input = build({ contact: "0801020304" })
  expect(errors(input)).toEqual({ contact: ["blank"] })
  expect(input.attemptKey).toBe("0801020304")
})

test("tronque un contact brut à 20 caractères pour le journal", () => {
  expect(new CredentialsInput({ contact: "x".repeat(40) }).attemptKey).toBe("x".repeat(20))
})

test("exige un PIN à 4 chiffres", () => {
  expect(errors(build({ pin: "" }))).toEqual({ pin: ["blank"] })
  expect(errors(build({ pin: "12a4" }))).toEqual({ pin: ["invalid"] })
})

test("ADR-0086 §4.5 : le client est le site par défaut, ou l'une des deux coques, rien d'autre", () => {
  expect(build().client).toBe("web")
  for (const client of ["web", "android_student", "android_teacher"]) expect(errors(build({ client })), client).toEqual({})
  expect(errors(build({ client: "ios" }))).toEqual({ client: ["inclusion"] })
})

test.each([
  ["web", ["student", "teacher", "school_admin", "team"]],
  ["android_student", ["student"]],
  ["android_teacher", ["teacher"]],
])("ADR-0086 §4.5 : %s admet %o", (client, admitted) => {
  expect(User.ROLES.filter((role) => new CredentialsInput({ client }).admits(role))).toEqual(admitted)
})
