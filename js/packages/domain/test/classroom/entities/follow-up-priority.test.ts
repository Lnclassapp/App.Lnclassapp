import { expect, test } from "vitest"
import { FollowUpPriority } from "../../../src/classroom/entities/follow-up-priority.ts"

test.each([
  [40, 38, 1, true],
  [12, 0, 4, true],
  [12, 2, 0, true],
  [0, 0, 3, false],
  [20, 0, 0, false],
])("%i élèves, %i en retard, %i exercices en cours : à suivre %s", (students, lateStudents, activeAssignments, expected) => {
  expect(FollowUpPriority.isToFollow({ students, lateStudents, activeAssignments })).toBe(expected)
})

test("plus d'élèves en retard d'abord, puis plus d'exercices en cours, puis l'ordre donné", () => {
  const rows = [
    ["1ère D", 0, 4],
    ["Tle D", 38, 1],
    ["2de A", 3, 1],
    ["6e 1", 0, 4],
    ["5e 2", 0, 6],
  ] as const
  const sorted = rows
    .map(([name, lateStudents, activeAssignments], position) => ({
      name,
      rank: FollowUpPriority.rank({ lateStudents, activeAssignments, position }),
    }))
    .sort(({ rank: a }, { rank: b }) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  expect(sorted.map(({ name }) => name)).toEqual(["Tle D", "2de A", "5e 2", "1ère D", "6e 1"])
})
