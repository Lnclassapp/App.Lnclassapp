import { expect, test } from "vitest"
import { SchoolHolidayInput } from "../../../src/school/dtos/school-holiday-input.ts"

const input = (attributes: ConstructorParameters<typeof SchoolHolidayInput>[0] = {}) =>
  new SchoolHolidayInput({ startsOn: "2026-12-19", endsOn: "2027-01-04", label: " Congés  de Noël ", ...attributes })

test("une période complète est valide, libellé resserré ; un seul jour aussi", () => {
  expect(input()).toMatchObject({ isValid: true, startsOn: "2026-12-19", endsOn: "2027-01-04", label: "Congés de Noël" })
  expect(input({ endsOn: "2026-12-19" }).isValid).toBe(true)
})

test("les deux dates et le libellé sont obligatoires", () => {
  expect(new SchoolHolidayInput().errors.toRecord()).toEqual({ starts_on: ["blank"], ends_on: ["blank"], label: ["blank"] })
  expect(input({ label: "  " }).errors.toRecord()).toEqual({ label: ["blank"] })
})

test("le libellé compte 60 caractères au plus", () => {
  expect(input({ label: "a".repeat(60) }).isValid).toBe(true)
  expect(input({ label: "a".repeat(61) }).errors.toRecord()).toEqual({ label: [{ code: "too_long", count: 60 }] })
})

test("la fin ne précède pas le début", () => {
  expect(input({ endsOn: "2026-12-18" }).errors.toRecord()).toEqual({ ends_on: ["before_start"] })
})

test.each([
  ["28/12/2026", "2026-12-28"],
  ["1-9-2026", "2026-09-01"],
  ["2026/9/1", "2026-09-01"],
  ["2026-12-28T10:30", "2026-12-28"],
  ["28/12/2026 10:30:00", "2026-12-28"],
  ["2026-02-31", null],
  ["2026-13-01", null],
  ["2026-12.28", null],
  ["demain", null],
])("la date %j se lit %j, comme en Rails", (text, date) => {
  expect(input({ startsOn: text }).startsOn).toBe(date)
})

test.each(["20261228", "20261-12-28", "28 déc. 2026"])("la date %j, que Rails devine, est refusée (PORTAGE.md)", (text) => {
  expect(input({ startsOn: text }).errors.toRecord()).toEqual({ starts_on: ["blank"] })
})
