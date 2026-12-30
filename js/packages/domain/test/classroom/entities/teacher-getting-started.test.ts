import { expect, test } from "vitest"
import { TeacherGettingStarted, type TeacherGettingStartedFacts } from "../../../src/classroom/entities/teacher-getting-started.ts"

const facts = (changes: Partial<TeacherGettingStartedFacts> = {}): TeacherGettingStartedFacts => ({
  classrooms: 1,
  linkShared: false,
  students: 0,
  firstAssignment: false,
  activeClass: false,
  firstClassroomPublicId: "c1",
  ...changes,
})

test("quatre étapes, dans l'ordre, avec celles qui sont faites", () => {
  const given = facts({ classrooms: 2, linkShared: true, students: 2 })
  expect(TeacherGettingStarted.steps(given)).toEqual([
    { key: "classrooms", done: true, progress: null },
    { key: "share", done: true, progress: null },
    { key: "students", done: false, progress: 2 },
    { key: "assignment", done: false, progress: null },
  ])
  expect(TeacherGettingStarted.doneCount(given)).toBe(2)
})

test("5 élèves terminent la troisième étape, sans jamais dépasser l'objectif", () => {
  expect(TeacherGettingStarted.steps(facts({ students: 5 }))[2]?.done).toBe(true)
  expect(TeacherGettingStarted.steps(facts({ students: 41 }))[2]?.progress).toBe(TeacherGettingStarted.STUDENTS_GOAL)
})

test("sans classe, la première étape n'est pas faite", () => {
  const given = facts({ classrooms: 0, firstClassroomPublicId: null })
  expect(TeacherGettingStarted.steps(given)[0]?.done).toBe(false)
  expect(TeacherGettingStarted.doneCount(given)).toBe(0)
})

test("visible jusqu'au premier devoir donné, quelles que soient les autres étapes", () => {
  expect(TeacherGettingStarted.isVisible(facts())).toBe(true)
  expect(TeacherGettingStarted.isVisible(facts({ linkShared: true, students: 9 }))).toBe(true)
  expect(TeacherGettingStarted.isVisible(facts({ firstAssignment: true }))).toBe(false)
})
