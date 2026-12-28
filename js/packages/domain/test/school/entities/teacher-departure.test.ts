import { expect, test } from "vitest"
import { TeacherDeparture, type TeacherDepartureAttributes } from "../../../src/school/entities/teacher-departure.ts"

const departure = (overrides: Partial<TeacherDepartureAttributes> = {}) =>
  new TeacherDeparture({
    id: 1,
    teacherId: 2,
    schoolId: 3,
    detachedById: 4,
    detachedAt: new Date("2026-10-01T09:00:00Z"),
    reinstatedById: null,
    reinstatedAt: null,
    ...overrides,
  })

test("un départ sans réintégration est ouvert", () => {
  expect(departure().isOpen).toBe(true)
})

test("un départ réintégré est clos", () => {
  expect(departure({ reinstatedById: 4, reinstatedAt: new Date("2026-10-02T09:00:00Z") }).isOpen).toBe(false)
})

test("porte les colonnes de la table, rien d'autre", () => {
  const columns = ["id", "teacherId", "schoolId", "detachedById", "detachedAt", "reinstatedById", "reinstatedAt"]
  expect(Object.keys(departure())).toEqual(columns)
})
