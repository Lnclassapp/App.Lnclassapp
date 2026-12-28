import { expect, test } from "vitest"
import { User, type UserFields } from "../../../src/identity/entities/user.ts"

const build = (overrides: Partial<UserFields> = {}) =>
  new User({
    id: 1,
    publicId: "abc",
    lastName: "Kouassi",
    firstName: "Aya Marie",
    contact: "0701020304",
    gender: "female",
    role: "student",
    ...overrides,
  })
const errors = (overrides: Partial<UserFields>) => {
  const user = build(overrides)
  return user.isValid ? {} : user.errors.toRecord()
}

test("un élève complet est valide", () => {
  expect(build().isValid).toBe(true)
})

test("normalise les espaces sans toucher à la casse", () => {
  expect(build({ lastName: "  N'GUESSAN  ", firstName: " jean \u00a0 Élie " })).toMatchObject({
    lastName: "N'GUESSAN",
    firstName: "jean Élie",
    displayName: "jean Élie N'GUESSAN",
  })
})

test("accepte un nom null sans lever", () => {
  const user = build({ lastName: null, firstName: null })
  expect(user).toMatchObject({ lastName: null, firstName: null })
  expect(user.errors.empty).toBe(true)
  expect(user.isValid).toBe(false)
  expect(user.errors.toRecord()).toEqual({ last_name: ["blank"], first_name: ["blank"] })
})

test("limite le nom à 50 et les prénoms à 80 caractères", () => {
  expect(errors({ lastName: "a".repeat(50), firstName: "b".repeat(80) })).toEqual({})
  expect(errors({ lastName: "a".repeat(51), firstName: "b".repeat(81) })).toEqual({
    last_name: [{ code: "too_long", count: 50 }],
    first_name: [{ code: "too_long", count: 80 }],
  })
})

test("refuse chiffres et symboles dans un nom", () => {
  expect(errors({ firstName: "Aya2", lastName: "K@" })).toEqual({ first_name: ["invalid"], last_name: ["invalid"] })
})

test("accepte traits d'union et apostrophes typographiques", () => {
  expect(errors({ lastName: "Yao-N’Dri", firstName: "Marie-Ange" })).toEqual({})
})

test("exige un genre, un rôle et un contact au format", () => {
  expect(errors({ gender: "other", role: "parent", contact: "0801020304" })).toEqual({
    gender: ["inclusion"],
    role: ["inclusion"],
    contact: ["invalid"],
  })
})

test("un compte anonymisé n'a plus de contact", () => {
  expect(build({ contact: null, anonymizedAt: new Date("2026-09-25") })).toMatchObject({ isValid: true, isAnonymized: true })
  expect(build().isAnonymized).toBe(false)
})

test("un compte team exige un sous-rôle, les autres n'en ont pas", () => {
  expect(build({ role: "team", teamRole: "admin" })).toMatchObject({ isValid: true, isTeam: true })
  expect(build().isStudent).toBe(true)
  expect(errors({ role: "team", teamRole: null })).toEqual({ team_role: ["inclusion"] })
  expect(errors({ role: "team", teamRole: "boss" })).toEqual({ team_role: ["inclusion"] })
  expect(errors({ role: "teacher", teamRole: "admin" })).toEqual({ team_role: ["present"] })
})

test("un compte pas encore enregistré n'a ni id ni public_id à lire", () => {
  const draft = build({ id: null, publicId: null })
  expect(() => draft.id).toThrow("non enregistré")
  expect(() => draft.publicId).toThrow("non enregistré")
})
