import { expect, test } from "vitest"
import { DeletionRequestInput } from "../../../src/identity/dtos/deletion-request-input.ts"

// Sans test Ruby propre : ce que rend le type date d'ActiveModel.
test.each([
  ["2026-09-01", "2026-09-01"],
  ["01/09/2026", "2026-09-01"],
  ["2026-02-30", null],
  ["demain", null],
  ["", null],
  [null, null],
])("%o se lit %o", (raw, date) => {
  const input = new DeletionRequestInput({ requestedOn: raw })
  expect(input.requestedOn).toBe(date)
  expect(input.isValid).toBe(date !== null)
  expect(input.errors.toRecord()).toEqual(date === null ? { requested_on: ["blank"] } : {})
})
