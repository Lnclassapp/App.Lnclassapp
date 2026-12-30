import { expect, test } from "vitest"
import { Assignable } from "../../../src/classroom/entities/assignable.ts"

test("seul un exercice s'assigne (ADR-0072 §4.1)", () => {
  expect(new Assignable({ type: "Exercise", id: 3, key: "Xy12", name: "Mitose" }).key).toBe("Xy12")
  expect(new Assignable({ type: "Exercise", id: 1, key: "Ab34" }).name).toBeNull()
  expect(Assignable.TYPES).toEqual(["Exercise"])
})

test.each(["Course", "Essential", "ExamSubject"])("le type %s est refusé", (type) => {
  expect(() => new Assignable({ type, id: 1, key: "svt" })).toThrow(type)
})
