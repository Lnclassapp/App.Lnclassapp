import { expect, test } from "vitest"
import { DrenaInput } from "../../../src/school/dtos/drena-input.ts"

test("normalise les espaces sans changer la casse", () => {
  expect(new DrenaInput({ name: "  Abidjan   1  PLATEAU " })).toMatchObject({ isValid: true, name: "Abidjan 1 PLATEAU" })
})

test.each([[null], [""], ["   "], [undefined]])("exige un nom : %j n'est signalé que vide, pas invalide", (name) => {
  const input = new DrenaInput({ name })
  expect(input.name).toBeNull()
  expect(input.errors.toRecord()).toEqual({ name: ["blank"] })
})

test("limite le nom à 80 caractères, espaces retirés", () => {
  expect(new DrenaInput({ name: "a".repeat(80) }).isValid).toBe(true)
  expect(new DrenaInput({ name: ` ${"a".repeat(80)} ` }).isValid).toBe(true)
  expect(new DrenaInput({ name: "a".repeat(81) }).errors.toRecord()).toEqual({ name: [{ code: "too_long", count: 80 }] })
})

test.each([["???"], ["π"], ["« — »"]])("DR-08 : refuse %s, sans lettre ni chiffre latin", (name) => {
  expect(new DrenaInput({ name }).errors.toRecord()).toEqual({ name: ["invalid"] })
})

test("accepte un nom accentué ou un seul chiffre", () => {
  expect(["Bouaké 1", "1"].every((name) => new DrenaInput({ name }).isValid)).toBe(true)
})
