import { expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { PurgeArchivedStaffPolicy } from "../../../src/school/policies/purge-archived-staff-policy.ts"
import { RegenerateCodesInBulkPolicy } from "../../../src/school/policies/regenerate-codes-in-bulk-policy.ts"
import { RestoreSchoolStaffPolicy } from "../../../src/school/policies/restore-school-staff-policy.ts"
import { SetStaffPositionPolicy } from "../../../src/school/policies/set-staff-position-policy.ts"
import { failure } from "../../../src/shared/result.ts"

const ACTORS = {
  admin: new Actor({ userId: 1, role: "team", teamRole: "admin" }),
  field: new Actor({ userId: 1, role: "team", teamRole: "field" }),
  content: new Actor({ userId: 1, role: "team", teamRole: "content" }),
  "équipe sans sous-rôle": new Actor({ userId: 1, role: "team" }),
  head: new Actor({ userId: 1, role: "school_admin", schoolId: 7, staffPosition: "head" }),
  deputy: new Actor({ userId: 1, role: "school_admin", schoolId: 7, staffPosition: "deputy" }),
  educator: new Actor({ userId: 1, role: "school_admin", schoolId: 7, staffPosition: "educator" }),
  secretary: new Actor({ userId: 1, role: "school_admin", schoolId: 7, staffPosition: "secretary" }),
  "direction sans fonction": new Actor({ userId: 1, role: "school_admin", schoolId: 7 }),
  enseignant: new Actor({ userId: 1, role: "teacher", schoolId: 7 }),
  élève: new Actor({ userId: 1, role: "student" }),
  personne: null,
}

test.each([
  ["ID-19 à 21 : restaurer une direction : admin et field", RestoreSchoolStaffPolicy, ["admin", "field"]],
  ["ED-21 à 23 : changer une fonction : admin et field, aucune direction, chef compris", SetStaffPositionPolicy, ["admin", "field"]],
  ["RM-09, RM-22 : régénérer en masse : le seul admin", RegenerateCodesInBulkPolicy, ["admin"]],
  ["ADR-0077 §4.3 : supprimer les archivés : le système seul, sans acteur", PurgeArchivedStaffPolicy, ["personne"]],
])("%s", (_title, Policy, allowed) => {
  for (const [name, actor] of Object.entries(ACTORS)) {
    const result = new Policy().call({ actor })
    if (allowed.includes(name)) expect(result.ok, name).toBe(true)
    else expect(result, name).toEqual(failure("forbidden"))
  }
})
