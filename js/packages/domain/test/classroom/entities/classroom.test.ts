import { expect, test } from "vitest"
import { Classroom, type ClassroomFields } from "../../../src/classroom/entities/classroom.ts"

const build = (changes: ClassroomFields = {}) =>
  new Classroom({ name: " 3ème  2 ", schoolId: 1, levelId: 4, schoolYear: "2026-2027", ...changes })

test("valeurs par défaut : active, 80 places, aucun enseignant ni élève", () => {
  const classroom = build()
  expect(classroom.isValid).toBe(true)
  expect(classroom).toMatchObject({ name: "3ème 2", isActive: true, maxStudents: 80, teacherIds: [], activeStudentsCount: 0 })
})

test.each([
  ["name", "blank", { name: null }],
  ["name", { code: "too_long", count: 15 }, { name: "a".repeat(16) }],
  ["school_id", "blank", { schoolId: null }],
  ["level_id", "blank", { levelId: null }],
  ["status", "inclusion", { status: "closed" }],
  ["max_students", { code: "in", count: "1..150" }, { maxStudents: 0 }],
  ["max_students", { code: "in", count: "1..150" }, { maxStudents: 151 }],
  ["school_year", "invalid", { schoolYear: "2026" }],
])("%s refusé (%j)", (attribute, error, changes) => {
  const classroom = build(changes)
  expect(classroom.isValid).toBe(false)
  expect(classroom.errors.toRecord()).toEqual({ [attribute]: [error] })
})

test("complète à partir du plafond", () => {
  expect(build({ activeStudentsCount: 79 }).isFull).toBe(false)
  expect(build({ activeStudentsCount: 80 }).isFull).toBe(true)
  expect(build({ maxStudents: 2, activeStudentsCount: 2 }).isFull).toBe(true)
  expect(build({ status: "archived" }).isActive).toBe(false)
  expect(build({ teacherIds: [7] }).teacherIds).toEqual([7])
})

test("lire l'id d'une classe pas encore enregistrée est une faute", () => {
  expect(() => build().id).toThrow("id")
  expect(build({ id: 9 }).id).toBe(9)
})
