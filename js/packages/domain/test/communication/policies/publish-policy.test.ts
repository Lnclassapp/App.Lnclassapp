import { expect, test } from "vitest"
import { PublishPolicy } from "../../../src/communication/policies/publish-policy.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, outcome } from "../builders.ts"

const LAURIERS = 10
const BOUAKE = 20
const team = actor("team")
const direction = actor("school_admin", { schoolId: LAURIERS })
const teacher = actor("teacher", { schoolId: LAURIERS })
type Facts = Partial<Omit<Parameters<PublishPolicy["call"]>[0], "actor">>
const call = (someone: Actor | null, facts: Facts = {}) =>
  new PublishPolicy().call({
    actor: someone,
    scope: "school",
    schoolId: LAURIERS,
    audience: "students",
    classroomIds: [],
    teachableClassroomIds: [],
    ...facts,
  })
const NATIONAL = { scope: "national", schoolId: null }
const TAUGHT = { audience: "classrooms", classroomIds: [3], teachableClassroomIds: [3] }

test.each(["all", "students", "teachers", "school_admins"])(
  "AN-01, AN-02 — l'équipe écrit à « %s », partout ou dans un établissement",
  (audience) => {
    expect(outcome(call(team, { ...NATIONAL, audience }))).toBe("ok")
    expect(outcome(call(team, { schoolId: BOUAKE, audience }))).toBe("ok")
  },
)
test.each(["students", "teachers", "school_admins"])("AN-03 — la direction écrit à « %s » dans son établissement", (audience) => {
  expect(outcome(call(direction, { audience }))).toBe("ok")
})
test("AN-05 — l'enseignant écrit aux classes où il enseigne", () => {
  expect(outcome(call(teacher, { audience: "classrooms", classroomIds: [3, 4], teachableClassroomIds: [3, 4, 5] }))).toBe("ok")
})

test.each<[string, Actor | null, Facts]>([
  ["un visiteur", null, {}],
  ["un élève", actor("student", { schoolId: LAURIERS }), {}],
  ["l'équipe, nationale avec un établissement", team, { scope: "national" }],
  ["l'équipe, établissement inconnu", team, { schoolId: null }],
  ["l'équipe, portée inconnue", team, { scope: "world", schoolId: null }],
  ["l'équipe vers des classes", team, { audience: "classrooms" }],
  ["l'équipe avec une classe cochée", team, { classroomIds: [3] }],
  ["AN-04 — la direction, autre établissement", direction, { schoolId: BOUAKE }],
  ["AN-04 — la direction, nationale", direction, NATIONAL],
  ["AN-04 — la direction, nationale avec son établissement", direction, { scope: "national" }],
  ["AN-04 — la direction à « Tous »", direction, { audience: "all" }],
  ["la direction sans établissement", actor("school_admin"), { schoolId: null }],
  ["la direction vers des classes", direction, { audience: "classrooms" }],
  ["la direction avec une classe cochée", direction, { classroomIds: [3] }],
  ["AN-06 — l'enseignant, une classe qu'il n'a pas", teacher, { audience: "classrooms", classroomIds: [3, 6], teachableClassroomIds: [3] }],
  ["AN-06 — l'enseignant, une classe inconnue", teacher, { ...TAUGHT, classroomIds: [null] }],
  ["l'enseignant vers un rôle", teacher, { ...TAUGHT, audience: "students" }],
  ["l'enseignant, autre établissement", teacher, { ...TAUGHT, schoolId: BOUAKE }],
  ["l'enseignant, nationale", teacher, { ...TAUGHT, ...NATIONAL }],
  ["l'enseignant, nationale avec son établissement", teacher, { ...TAUGHT, scope: "national" }],
  ["l'enseignant sans établissement", actor("teacher"), { ...TAUGHT, schoolId: null }],
])("refusé : %s", (_, someone, facts) => {
  expect(outcome(call(someone, facts))).toBe("forbidden")
})

test("AN-06 — sans classe, l'enseignant est invité à en choisir une : une erreur de saisie, pas un refus", () => {
  expect(call(teacher, { ...TAUGHT, classroomIds: [] })).toEqual({
    ok: false,
    code: "invalid",
    errors: { classroom_public_ids: ["no_classroom"] },
  })
})
