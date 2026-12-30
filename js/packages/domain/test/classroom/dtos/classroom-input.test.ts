import { expect, test } from "vitest"
import { ClassroomInput, type ClassroomInputFields } from "../../../src/classroom/dtos/classroom-input.ts"

const build = (changes: ClassroomInputFields = {}) =>
  new ClassroomInput({
    schoolPublicId: "abcdefghijkmno",
    levelSlug: "tle",
    seriesSlug: "d",
    name: "Tle D 7",
    maxStudents: "60",
    ...changes,
  })
const errorsOf = (changes: ClassroomInputFields) => {
  const input = build(changes)
  return input.isValid ? {} : input.errors.toRecord()
}
const OUT_OF_RANGE = { code: "in", count: "1..150" }

test("une saisie complète est valide, plafond converti en entier", () => {
  expect(build().isValid).toBe(true)
  expect(build()).toMatchObject({
    schoolPublicId: "abcdefghijkmno",
    levelSlug: "tle",
    seriesSlug: "d",
    name: "Tle D 7",
    maxStudents: 60,
  })
})

test("le plafond vaut 80 par défaut", () => {
  expect(new ClassroomInput().maxStudents).toBe(80)
})

test("normalise les espaces du nom sans changer la casse ; une série vide devient null", () => {
  expect(build({ name: "  tle   d 7 ", seriesSlug: " ", levelSlug: " tle " })).toMatchObject({
    name: "tle d 7",
    levelSlug: "tle",
    seriesSlug: null,
  })
})

test("exige l'établissement, le niveau et le nom", () => {
  const changes = { schoolPublicId: "", levelSlug: "", name: "   " }
  expect(errorsOf(changes)).toEqual({ school_public_id: ["blank"], level_slug: ["blank"], name: ["blank"] })
  expect(build(changes).levelSlug).toBeNull()
})

test("limite le nom à 15 caractères", () => {
  expect(errorsOf({ name: "a".repeat(15) })).toEqual({})
  expect(errorsOf({ name: "a".repeat(16) })).toEqual({ name: [{ code: "too_long", count: 15 }] })
})

test.each([
  [1, {}],
  [150, {}],
  [0, { max_students: [OUT_OF_RANGE] }],
  [151, { max_students: [OUT_OF_RANGE] }],
  ["", { max_students: ["not_a_number"] }],
  // Le type entier de Rails lit « douze » comme 0.
  ["douze", { max_students: [OUT_OF_RANGE] }],
])("le plafond %j donne %j", (maxStudents, expected) => {
  expect(errorsOf({ maxStudents })).toEqual(expected)
})

test("toH donne les attributs de la classe", () => {
  expect(build().toH()).toEqual({ name: "Tle D 7", maxStudents: 60 })
})
