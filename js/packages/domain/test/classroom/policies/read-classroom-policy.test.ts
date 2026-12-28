import { expect, test } from "vitest"
import { ReadClassroomLessonPolicy } from "../../../src/classroom/policies/read-classroom-lesson-policy.ts"
import { ReadClassroomPolicy } from "../../../src/classroom/policies/read-classroom-policy.ts"
import { actor, outcome, SCHOOL_ID } from "./support.ts"

const classroom = { teacherIds: [1], studentIds: [2], schoolId: SCHOOL_ID }

test.each([
  ["l'équipe", actor("team", { userId: 9 }), { showRoster: true }],
  ["son enseignant", actor("teacher"), { showRoster: true }],
  ["la direction de l'école", actor("school_admin", { userId: 9 }), { showRoster: true }],
  ["son élève, sans la liste", actor("student", { userId: 2 }), { showRoster: false }],
  ["son enseignant depuis un autre établissement", actor("teacher", { schoolId: 8 }), "forbidden: other_school"],
  ["un autre enseignant, d'une autre école", actor("teacher", { userId: 3, schoolId: 8 }), "forbidden"],
  ["la direction d'une autre école", actor("school_admin", { userId: 9, schoolId: 8 }), "forbidden"],
  ["une direction sans école", actor("school_admin", { userId: 9, schoolId: null }), "forbidden"],
  ["un autre enseignant", actor("teacher", { userId: 3 }), "forbidden"],
  ["un autre élève", actor("student", { userId: 3 }), "forbidden"],
  ["un visiteur", null, "forbidden"],
])("lire la classe : %s", (_who, someone, expected) => {
  const result = new ReadClassroomPolicy().call({ actor: someone, classroom })
  expect(result.ok ? result.value : outcome(result)).toEqual(expected)
})

test.each([
  ["l'équipe assigne", actor("team", { userId: 9 }), { canAssign: true }],
  ["son enseignant assigne", actor("teacher"), { canAssign: true }],
  ["la direction de l'établissement lit sans assigner", actor("school_admin", { userId: 5 }), { canAssign: false }],
  ["la direction d'un autre établissement ne la voit pas", actor("school_admin", { userId: 5, schoolId: 8 }), "not_found"],
  ["une direction sans établissement non plus", actor("school_admin", { userId: 5, schoolId: null }), "not_found"],
  ["son élève", actor("student", { userId: 2 }), "forbidden"],
  ["un autre enseignant", actor("teacher", { userId: 3 }), "forbidden"],
  ["un visiteur", null, "forbidden"],
  ["son enseignant depuis un autre établissement", actor("teacher", { schoolId: 8 }), "forbidden: other_school"],
])("lire une leçon de la classe : %s", (_who, someone, expected) => {
  const result = new ReadClassroomLessonPolicy().call({ actor: someone, classroom })
  expect(result.ok ? result.value : outcome(result)).toEqual(expected)
})
