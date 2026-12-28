import { expect, test } from "vitest"
import { SchoolInput } from "../../../src/school/dtos/school-input.ts"
import { School } from "../../../src/school/entities/school.ts"

const input = (overrides: ConstructorParameters<typeof SchoolInput>[0] = {}) =>
  new SchoolInput({
    drenaPublicId: "drena-abidjan1",
    name: " Lycée  Classique d'Abidjan ",
    sigle: " LCA ",
    schoolType: "public",
    status: "active",
    cycle: "both",
    ...overrides,
  })
const errors = (overrides: ConstructorParameters<typeof SchoolInput>[0]) => input(overrides).errors.toRecord()

test("une saisie complète est valide ; les espaces sont resserrés, la casse est gardée", () => {
  const school = input()
  expect(school).toMatchObject({ isValid: true, drenaPublicId: "drena-abidjan1" })
  expect(school.toH()).toEqual({
    name: "Lycée Classique d'Abidjan",
    sigle: "LCA",
    schoolType: "public",
    status: "active",
    cycle: "both",
    nationalCode: null,
  })
})

test("CP-10 : le code national est facultatif, 6 chiffres, espaces retirés (ADR-0063)", () => {
  expect(input({ nationalCode: " 012 345 " }).toH().nationalCode).toBe("012345")
  expect(input({ nationalCode: "  " })).toMatchObject({ isValid: true, nationalCode: null })
  expect(errors({ nationalCode: "12345" })).toEqual({ national_code: ["invalid"] })
})

test("le sigle est facultatif : vide, il vaut null", () => {
  expect(input({ sigle: "   " })).toMatchObject({ isValid: true, sigle: null })
  expect(input({ sigle: null }).toH().sigle).toBeNull()
})

test("le type, le statut et le cycle sont pris dans leurs listes fermées, mixte compris", () => {
  expect(School.SCHOOL_TYPES.every((schoolType) => input({ schoolType }).isValid)).toBe(true)
  expect(School.STATUSES.every((status) => input({ status }).isValid)).toBe(true)
  expect(School.CYCLES.every((cycle) => input({ cycle }).isValid)).toBe(true)
  expect(School.SCHOOL_TYPES).toContain("mixed")
  expect(errors({ schoolType: "privée" })).toEqual({ school_type: ["inclusion"] })
  expect(errors({ status: "closed" })).toEqual({ status: ["inclusion"] })
  expect(errors({ cycle: "second" })).toEqual({ cycle: ["inclusion"] })
  expect(errors({ cycle: null })).toEqual({ cycle: ["inclusion"] })
})

test("la DRENA et le nom sont obligatoires ; nom et sigle sont bornés", () => {
  expect(input({ name: "a".repeat(School.NAME_MAX), sigle: "b".repeat(School.SIGLE_MAX) }).isValid).toBe(true)
  expect(errors({ name: "a".repeat(School.NAME_MAX + 1) })).toEqual({ name: [{ code: "too_long", count: 150 }] })
  expect(errors({ sigle: "b".repeat(School.SIGLE_MAX + 1) })).toEqual({ sigle: [{ code: "too_long", count: 20 }] })
  expect(errors({ name: "  " })).toEqual({ name: ["blank"] })
  expect(errors({ drenaPublicId: "" })).toEqual({ drena_public_id: ["blank"] })
})
