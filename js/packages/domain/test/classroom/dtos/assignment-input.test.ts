import { expect, test } from "vitest"
import { AssignmentInput, type AssignmentInputFields } from "../../../src/classroom/dtos/assignment-input.ts"

const build = (changes: AssignmentInputFields = {}) =>
  new AssignmentInput({ classroomPublicId: "cls123", assignableType: "Exercise", assignableKey: " Xy12ab ", ...changes })
const errorsOf = (changes: AssignmentInputFields) => {
  const input = build(changes)
  return input.isValid ? {} : input.errors.toRecord()
}

test("accepte un exercice, clé débarrassée de ses espaces", () => {
  expect(build().isValid).toBe(true)
  expect(build().assignableKey).toBe("Xy12ab")
})

test.each([null, "", "Course", "Essential", "ExamSubject", "course", "Orm::Course"])("refuse le type %j (ADR-0048)", (assignableType) => {
  expect(errorsOf({ assignableType })).toEqual({ assignable_type: ["inclusion"] })
})

test("exige la classe et la clé de la ressource", () => {
  expect(errorsOf({ classroomPublicId: null, assignableKey: "   " })).toEqual({
    classroom_public_id: ["blank"],
    assignable_key: ["blank"],
  })
})

test("sans l'étape des jours, l'assignation reste valide et weekdays est null", () => {
  expect(errorsOf({ weekdays: null })).toEqual({})
  expect(build({ weekdays: null }).weekdays).toBeNull()
})

test("la modale des jours exige au moins un jour, et garde les jours cochés", () => {
  expect(errorsOf({ weekdays: ["1", "3"] })).toEqual({})
  expect(build({ weekdays: ["1", "3"] }).weekdays).toEqual([1, 3])
  expect(errorsOf({ weekdays: [] })).toEqual({ weekdays: ["blank"] })
  expect(errorsOf({ weekdays: "pas-une-liste" })).toEqual({ weekdays: ["inclusion"] })
})
