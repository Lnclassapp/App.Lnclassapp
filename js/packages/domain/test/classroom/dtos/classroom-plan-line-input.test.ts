import { expect, test } from "vitest"
import { type ClassroomPlanLineFields, ClassroomPlanLineInput } from "../../../src/classroom/dtos/classroom-plan-line-input.ts"

const errorsOf = (changes: ClassroomPlanLineFields) => {
  const input = new ClassroomPlanLineInput({ publicCount: "4", privateCount: "2", ...changes })
  return input.isValid ? {} : input.errors.toRecord()
}

test("deux entiers de 0 à 30 sont valides et deviennent les nombres par type", () => {
  const input = new ClassroomPlanLineInput({ publicCount: " 30 ", privateCount: "0" })
  expect(input.isValid).toBe(true)
  expect(input.counts).toEqual({ public: 30, private: 0 })
  expect(new ClassroomPlanLineInput({ publicCount: 7, privateCount: "3" }).counts).toEqual({ public: 7, private: 3 })
})

test.each([
  [
    { publicCount: "", privateCount: null },
    { public_count: ["blank"], private_count: ["blank"] },
  ],
  [{ publicCount: "quatre" }, { public_count: ["not_a_number"] }],
  [{ publicCount: "2.5" }, { public_count: ["not_an_integer"] }],
  [{ privateCount: "-1" }, { private_count: [{ code: "greater_than_or_equal_to", count: 0 }] }],
  [{ privateCount: "31" }, { private_count: [{ code: "less_than_or_equal_to", count: 30 }] }],
])("%j est refusé", (changes, expected) => {
  expect(errorsOf(changes)).toEqual(expected)
})

test("un texte n'est jamais changé en zéro", () => {
  expect(new ClassroomPlanLineInput({ publicCount: "quatre" }).publicCount).toBe("quatre")
})

test("depuis les nombres d'une ligne, un nombre non défini reste vide", () => {
  expect(ClassroomPlanLineInput.fromCounts({ public: 4, private: null })).toMatchObject({ publicCount: "4", privateCount: null })
})
