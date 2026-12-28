import { expect, test } from "vitest"
import { type ClassroomSettingsFields, ClassroomSettingsInput } from "../../../src/classroom/dtos/classroom-settings-input.ts"

const build = (changes: ClassroomSettingsFields = {}) => new ClassroomSettingsInput({ suffix: "A", maxStudents: "95", ...changes })

test("une saisie complète est valide, plafond converti en entier, suffixe compacté", () => {
  const input = build({ suffix: "  Excellence   2 " })
  expect(input.isValid).toBe(true)
  expect(input).toMatchObject({ suffix: "Excellence 2", maxStudents: 95 })
})

test.each(["", "   ", null])("exige la fin du nom (%j)", (suffix) => {
  const input = build({ suffix })
  expect(input.isValid).toBe(false)
  expect(input.errors.toRecord()).toEqual({ suffix: ["blank"] })
})

test.each([
  [1, true],
  [150, true],
  [0, false],
  [151, false],
  ["", false],
  ["abc", false],
  [null, false],
])("le plafond %j, entre 1 et 150 : %s", (maxStudents, expected) => {
  expect(build({ maxStudents }).isValid).toBe(expected)
})
