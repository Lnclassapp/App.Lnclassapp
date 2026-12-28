import { describe, expect, test } from "vitest"
import { Actor, type ActorFields } from "../../../src/identity/entities/actor.ts"
import { School } from "../../../src/school/entities/school.ts"
import { ManageSchoolStructurePolicy } from "../../../src/school/policies/manage-school-structure-policy.ts"
import { ManageSchoolTeachersPolicy } from "../../../src/school/policies/manage-school-teachers-policy.ts"
import { failure } from "../../../src/shared/result.ts"

/** ADR-0092 : une direction a une fonction ; « head » par défaut, rang « gestion ». */
const actor = (role: string, fields: Partial<ActorFields> = {}) =>
  new Actor({ userId: 1, role, staffPosition: role === "school_admin" ? "head" : null, ...fields })
const school = (status = "active") => new School({ id: 7, status })
const forbidden = failure("forbidden")

describe.each([
  ["structure", new ManageSchoolStructurePolicy()],
  ["enseignants", new ManageSchoolTeachersPolicy()],
])("%s (ADR-0071 §4.1)", (_name, policy) => {
  test("ED-35 : autorise le chef d'établissement et l'adjoint sur leur établissement actif", () => {
    for (const staffPosition of ["head", "deputy"]) {
      expect(policy.call({ actor: actor("school_admin", { schoolId: 7, staffPosition }), school: school() }).ok, staffPosition).toBe(true)
    }
  })

  test("ED-30, ED-31 : refuse l'éducateur, la secrétaire et une direction sans fonction connue", () => {
    for (const staffPosition of ["educator", "secretary", null, "principal"]) {
      expect(policy.call({ actor: actor("school_admin", { schoolId: 7, staffPosition }), school: school() })).toEqual(forbidden)
    }
  })

  test("refuse la direction de A sur B", () => {
    expect(policy.call({ actor: actor("school_admin", { schoolId: 8 }), school: school() })).toEqual(forbidden)
  })

  test("refuse la direction sur son établissement inactif ou en brouillon", () => {
    for (const status of ["inactive", "draft"]) {
      expect(policy.call({ actor: actor("school_admin", { schoolId: 7 }), school: school(status) }), status).toEqual(forbidden)
    }
  })

  test("refuse l'élève, l'enseignant, la direction sans établissement et l'anonyme", () => {
    for (const who of [actor("student"), actor("teacher", { schoolId: 7 }), actor("school_admin"), null]) {
      expect(policy.call({ actor: who, school: school() }), who?.role).toEqual(forbidden)
    }
  })

  test("refuse un établissement absent, à la direction comme à l'équipe", () => {
    for (const who of [actor("school_admin", { schoolId: 7 }), actor("team", { teamRole: "admin" })]) {
      expect(policy.call({ actor: who, school: null }), who.role).toEqual(forbidden)
    }
  })
})

test("la structure est ouverte à l'équipe sur tout établissement, quel que soit son statut", () => {
  for (const status of ["active", "draft", "inactive"]) {
    const result = new ManageSchoolStructurePolicy().call({ actor: actor("team", { teamRole: "admin" }), school: school(status) })
    expect(result.ok, status).toBe(true)
  }
})

test("les enseignants sont fermés à l'équipe, quel que soit son sous-rôle", () => {
  for (const teamRole of ["admin", "content", "field"]) {
    expect(new ManageSchoolTeachersPolicy().call({ actor: actor("team", { teamRole }), school: school() }), teamRole).toEqual(forbidden)
  }
})
