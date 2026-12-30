import { expect, test } from "vitest"
import { SchoolYear } from "../../../src/classroom/entities/school-year.ts"

test.each([
  ["2027-08-31", "2026-2027"],
  ["2027-09-01", "2027-2028"],
  ["2026-10-01", "2026-2027"],
])("le %s est dans l'année %s : elle commence le 1er septembre", (date, expected) => {
  expect(SchoolYear.current(date)).toBe(expected)
})

test.each([
  ["2026-2027", true],
  ["2026-2028", false],
  ["2026/2027", false],
  [null, false],
])("%s : format AAAA-AAAA à années consécutives %s", (value, expected) => {
  expect(SchoolYear.isValid(value)).toBe(expected)
})
