import { expect, test } from "vitest"
import { School, type SchoolAttributes } from "../../../src/school/entities/school.ts"

const build = (overrides: SchoolAttributes = {}) =>
  new School({
    drenaId: 1,
    name: "Lycée Classique d'Abidjan",
    sigle: "LCA",
    schoolType: "public",
    cycle: "both",
    status: "active",
    ...overrides,
  })
const errors = (overrides: SchoolAttributes) => build(overrides).errors.toRecord()

test("un établissement complet est valide", () => {
  expect(build()).toMatchObject({ isValid: true, isActive: true })
})

test("un établissement sans statut est actif", () => {
  expect(build({ status: null }).status).toBe("active")
  expect(build({ status: "draft" }).status).toBe("draft")
})

test("garde le nom tel que saisi, après squish", () => {
  const school = build({ name: "  lycée   MODERNE ", sigle: "  " })
  expect([school.name, school.sigle]).toEqual(["lycée MODERNE", null])
  expect(errors({ name: null })).toEqual({ name: ["blank"] })
  expect(build({ sigle: null }).sigle).toBeNull()
})

test("borne nom et sigle, et exige une DRENA", () => {
  expect(errors({ name: "a".repeat(151) })).toEqual({ name: [{ code: "too_long", count: 150 }] })
  expect(build({ name: "a".repeat(150), sigle: "a".repeat(20) }).isValid).toBe(true)
  expect(errors({ sigle: "a".repeat(21) })).toEqual({ sigle: [{ code: "too_long", count: 20 }] })
  expect(errors({ drenaId: null })).toEqual({ drena_id: ["blank"] })
})

test("type, cycle et statut sont des listes fermées", () => {
  expect(build({ schoolType: "mixed", status: "draft" }).isValid).toBe(true)
  expect(errors({ schoolType: "privée" })).toEqual({ school_type: ["inclusion"] })
  expect(errors({ cycle: "second" })).toEqual({ cycle: ["inclusion"] })
  expect(errors({ status: "archived" })).toEqual({ status: ["inclusion"] })
})

test.each([
  ["public", "public"],
  ["private", "private"],
  ["mixed", "private"],
])("un établissement %s suit le barème %s", (schoolType, plan) => {
  expect(build({ schoolType }).planType).toBe(plan)
})

test("un établissement du premier cycle seul le sait", () => {
  expect(build({ cycle: "first" }).isFirstCycleOnly).toBe(true)
  expect(build({ cycle: "both" }).isFirstCycleOnly).toBe(false)
})
