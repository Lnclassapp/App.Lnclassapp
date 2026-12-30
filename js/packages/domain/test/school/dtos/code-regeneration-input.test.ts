import { expect, test } from "vitest"
import { CodeRegenerationInput } from "../../../src/school/dtos/code-regeneration-input.ts"

const input = (attributes: ConstructorParameters<typeof CodeRegenerationInput>[0] = {}) =>
  new CodeRegenerationInput({ target: "school_codes", ...attributes })

test("les deux cibles sont connues, toute autre est refusée", () => {
  expect(input().isValid).toBe(true)
  expect(input({ target: "classroom_links" }).isValid).toBe(true)
  for (const target of ["users", null]) expect(input({ target }).errors.toRecord()).toEqual({ target: ["inclusion"] })
})

test.each([
  [" 3 912 ", 3912],
  ["3\u202f912", 3912],
  ["3\u00a0912", 3912],
  ["3.912", 3912],
  ["", null],
  ["douze", null],
  ["12345678", null],
  [undefined, null],
])("le nombre tapé %j se lit %j", (typedCount, count) => {
  expect(input({ typedCount }).typedCount).toBe(count)
})

test("l'année en cours seule est le défaut, et seul un non explicite l'éteint", () => {
  expect(input().currentYearOnly).toBe(true)
  expect(input({ currentYearOnly: "0" }).currentYearOnly).toBe(false)
  expect(input({ currentYearOnly: false }).currentYearOnly).toBe(false)
  expect(input({ currentYearOnly: "1" }).currentYearOnly).toBe(true)
})

test("la sélection est construite de ses paramètres", () => {
  expect(input({ selection: { drena: "abc", school: "" } }).selection.toH()).toEqual({ drena: "abc" })
  expect(input().selection.toH()).toEqual({})
})
