import { expect, test } from "vitest"
import { type PersonNameFields, PersonNameInput } from "../../../src/identity/dtos/person-name-input.ts"

const errors = (fields: PersonNameFields) => {
  const input = new PersonNameInput(fields)
  return input.isValid ? {} : input.errors.toRecord()
}

test("normalise les espaces sans changer la casse", () => {
  expect(new PersonNameInput({ lastName: "  KONÉ ", firstName: "aya   marie" })).toMatchObject({
    isValid: true,
    lastName: "KONÉ",
    firstName: "aya marie",
  })
})

test("exige les deux champs", () => {
  expect(errors({ lastName: null, firstName: null })).toEqual({ last_name: ["blank"], first_name: ["blank"] })
  expect(new PersonNameInput().firstName).toBeNull()
})

test("limite les longueurs et refuse les chiffres", () => {
  expect(errors({ lastName: "a".repeat(51), firstName: "Aya 2" })).toEqual({
    last_name: [{ code: "too_long", count: 50 }],
    first_name: ["invalid"],
  })
  expect(errors({ lastName: "a".repeat(50), firstName: "b".repeat(80) })).toEqual({})
  expect(errors({ lastName: "a", firstName: "b".repeat(81) })).toEqual({ first_name: [{ code: "too_long", count: 80 }] })
})
