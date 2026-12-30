import { expect, test } from "vitest"
import { type ClassroomFacts, DirectionAlerts } from "../../../src/school/entities/direction-alerts.ts"

type Counts = { students?: number; teachers?: number; assignments?: number; level?: string }

const facts = (name: string, { students = 20, teachers = 2, assignments = 1, level = "3eme" }: Counts = {}): ClassroomFacts => ({
  publicId: `c-${name}`,
  name,
  levelSlug: level,
  studentsCount: students,
  teachersCount: teachers,
  assignmentsInWindow: assignments,
})
const alerts = (classrooms: ClassroomFacts[] = [], schoolActive = true) => DirectionAlerts.call({ schoolActive, classrooms })

test("un établissement actif aux classes pourvues, remplies et occupées n'a pas d'alerte", () => {
  expect(alerts([facts("6ème 1"), facts("3ème 2", { assignments: 4 })])).toEqual([])
  expect(alerts()).toEqual([])
})

test("les quatre alertes, dans l'ordre : inactif, sans enseignant, sans élève, sans devoir", () => {
  const found = alerts(
    [facts("6ème 1", { teachers: 0 }), facts("5ème 1", { students: 0, assignments: 0 }), facts("3ème 2", { assignments: 0 })],
    false,
  )
  expect(found.map(({ kind, names }) => [kind, names])).toEqual([
    ["inactive", []],
    ["without_teacher", ["6ème 1"]],
    ["without_students", ["5ème 1"]],
    ["idle_classrooms", ["3ème 2"]],
  ])
})

test("un établissement inactif seul donne sa seule alerte, sans classe où mener", () => {
  expect(alerts([], false)).toEqual([{ kind: "inactive", names: [], others: 0, count: 1, lead: null }])
})

test.each([
  [2, 2, 0],
  [3, 3, 0],
  [4, 3, 1],
  [5, 3, 2],
])("%i classes : %i nommées dans l'ordre reçu, %i autres", (size, named, others) => {
  const names = ["6ème 1", "6ème 2", "5ème 1", "4ème 3", "3ème 2"]
  const classrooms = names.slice(0, size).map((name) => facts(name, { teachers: 0 }))
  expect(alerts(classrooms)).toEqual([{ kind: "without_teacher", names: names.slice(0, named), others, count: size, lead: classrooms[0] }])
})

test("l'alerte mène à sa première classe", () => {
  const [alert] = alerts([facts("6ème 1", { teachers: 0, level: "6eme" }), facts("5ème 1", { teachers: 0, level: "5eme" })])
  expect([alert?.lead?.publicId, alert?.lead?.levelSlug]).toEqual(["c-6ème 1", "6eme"])
})

test("sans devoir dans la fenêtre : inactive avec des élèves, vide sans élève", () => {
  const found = alerts([facts("A", { assignments: 0 }), facts("B"), facts("C", { students: 0, assignments: 0 })])
  expect(found.map(({ kind, names }) => [kind, names])).toEqual([
    ["without_students", ["C"]],
    ["idle_classrooms", ["A"]],
  ])
})

test("une classe peut être dans plusieurs alertes", () => {
  const found = alerts([facts("6ème 1", { teachers: 0, students: 0, assignments: 0 })])
  expect(found.map((alert) => alert.kind)).toEqual(["without_teacher", "without_students"])
})
