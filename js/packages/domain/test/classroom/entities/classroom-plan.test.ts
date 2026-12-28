import { expect, test } from "vitest"
import { ClassroomPlan } from "../../../src/classroom/entities/classroom-plan.ts"

const plan = new ClassroomPlan({
  entries: [
    { schoolType: "public", levelId: 1, seriesId: null, count: 4 },
    { schoolType: "private", levelId: 1, seriesId: null, count: 0 },
    { schoolType: "public", levelId: 7, seriesId: 105, count: 6 },
  ],
})

test("le nombre d'une entrée, par type, niveau et série", () => {
  expect(plan.count({ schoolType: "public", levelId: 1 })).toBe(4)
  expect(plan.count({ schoolType: "private", levelId: 1, seriesId: null })).toBe(0)
  expect(plan.count({ schoolType: "public", levelId: 7, seriesId: 105 })).toBe(6)
})

test("une entrée absente est null, pas zéro", () => {
  expect(plan.count({ schoolType: "public", levelId: 7, seriesId: 104 })).toBeNull()
  expect(plan.count({ schoolType: "private", levelId: 7, seriesId: 105 })).toBeNull()
  expect(plan.count({ schoolType: "public", levelId: 7 })).toBeNull()
})

test("un établissement mixte lit le barème privé (ADR-0030)", () => {
  expect(["public", "private", "mixed"].map(ClassroomPlan.schoolTypeFor)).toEqual(["public", "private", "private"])
  expect(plan.count({ schoolType: "mixed", levelId: 1 })).toBe(0)
})

test("les entrées, les types et les bornes", () => {
  expect(plan.entries).toHaveLength(3)
  expect(ClassroomPlan.SCHOOL_TYPES).toEqual(["public", "private"])
  expect(ClassroomPlan.COUNTS).toEqual({ min: 0, max: 30 })
  expect(new ClassroomPlan({ entries: [] }).entries).toEqual([])
})
