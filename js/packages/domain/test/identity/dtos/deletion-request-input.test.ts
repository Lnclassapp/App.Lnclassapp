import { expect, test } from "vitest"
import { DeletionRequestInput } from "../../../src/identity/dtos/deletion-request-input.ts"

// Sans test Ruby propre : ce que rend le type date d'ActiveModel.
test.each([
  ["2026-09-01", "2026-09-01"],
  ["01/09/2026", "2026-09-01"],
  ["2026-02-30", null],
  [" 2026-12-10T23:30:00 ", "2026-12-10"],
  ["10/12/2026 08:30", "2026-12-10"],
  ["2026-02-30T10:00", null],
  ["99999-01-01", "9999-12-31"],
  ["99999-02-30", null],
  ["demain", null],
  ["", null],
  [null, null],
])("%o se lit %o", (raw, date) => {
  const input = new DeletionRequestInput({ requestedOn: raw })
  expect(input.requestedOn).toBe(date)
  expect(input.isValid).toBe(date !== null)
  expect(input.errors.toRecord()).toEqual(date === null ? { requested_on: ["blank"] } : {})
})
