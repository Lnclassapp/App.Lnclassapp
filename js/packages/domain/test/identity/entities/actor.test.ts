import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"

test("porte l'utilisateur, le rôle, le sous-rôle et l'école", () => {
  const actor = new Actor({ userId: 1, role: "team", teamRole: "admin", schoolId: null })
  expect(actor).toMatchObject({ userId: 1, teamRole: "admin", isTeam: true })
})

test("sous-rôle et école sont facultatifs", () => {
  expect(new Actor({ userId: 2, role: "teacher" })).toMatchObject({ teamRole: null, schoolId: null, staffPosition: null })
})

test("chaque prédicat répond à son rôle", () => {
  const predicates = (role: string) => {
    const { isStudent, isTeacher, isSchoolAdmin, isTeam } = new Actor({ userId: 1, role })
    return [isStudent, isTeacher, isSchoolAdmin, isTeam]
  }
  expect(predicates("student")).toEqual([true, false, false, false])
  expect(predicates("teacher")).toEqual([false, true, false, false])
  expect(predicates("school_admin")).toEqual([false, false, true, false])
  expect(predicates("team")).toEqual([false, false, false, true])
})

test("refuse un rôle hors liste", () => {
  expect(() => new Actor({ userId: 1, role: "parent" })).toThrow("rôle inconnu")
})

test("le rang « gestion » : chef et adjoint d'une direction seulement (ADR-0092)", () => {
  const manages = (role: string, staffPosition: string | null) => new Actor({ userId: 1, role, staffPosition }).isSchoolManagement
  expect(["head", "deputy", "educator", "secretary", null].map((position) => manages("school_admin", position))).toEqual([
    true,
    true,
    false,
    false,
    false,
  ])
  expect(manages("teacher", "head")).toBe(false)
})
