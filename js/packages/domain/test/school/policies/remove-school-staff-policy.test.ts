import { expect, test } from "vitest"
import { Actor, type ActorFields } from "../../../src/identity/entities/actor.ts"
import { School } from "../../../src/school/entities/school.ts"
import { Staff, type StaffAttributes } from "../../../src/school/entities/staff.ts"
import { RemoveSchoolStaffPolicy } from "../../../src/school/policies/remove-school-staff-policy.ts"
import { failure } from "../../../src/shared/result.ts"

const NOW = new Date("2026-10-04T09:00:00Z")
const DAY = 86_400_000
const SCHOOL_A = 7
const SCHOOL_B = 8

const actor = (role: string, fields: Partial<ActorFields> = {}) =>
  new Actor({ userId: 1, role, staffPosition: role === "school_admin" ? "head" : null, ...fields })
const direction = (fields: Partial<ActorFields> = {}) => actor("school_admin", { schoolId: SCHOOL_A, ...fields })
const school = (id = SCHOOL_A, status = "active") => new School({ id, status })
const staff = (userId: number, days: number, fields: Partial<StaffAttributes> = {}) =>
  new Staff({
    userId,
    userPublicId: `u${userId}`,
    schoolId: SCHOOL_A,
    joinedVia: "code",
    joinedAt: new Date(NOW.getTime() - days * DAY),
    archivedAt: null,
    archivedById: null,
    position: "deputy",
    ...fields,
  })
const kofi = staff(1, 10)

type Input = Parameters<RemoveSchoolStaffPolicy["call"]>[0]
const call = (overrides: Partial<Input> = {}) =>
  new RemoveSchoolStaffPolicy().call({
    actor: direction(),
    school: school(),
    target: staff(2, 2),
    actorStaff: kofi,
    now: NOW,
    ...overrides,
  })
const forbidden = failure("forbidden")

test("l'équipe admin ou field retire toute direction, de tout établissement, même inactif", () => {
  for (const teamRole of ["admin", "field"]) {
    const team = { actor: actor("team", { teamRole }), actorStaff: null }
    expect(call(team).ok, teamRole).toBe(true)
    expect(call({ ...team, school: school(SCHOOL_B, "inactive"), target: staff(3, 10, { schoolId: SCHOOL_B }) }).ok, teamRole).toBe(true)
  }
})

test("l'équipe content est refusée", () => {
  expect(call({ actor: actor("team", { teamRole: "content" }), actorStaff: null })).toEqual(forbidden)
})

test("ID-11, ID-12 : une direction arrivée depuis 7 jours ou plus retire une autre direction de son établissement", () => {
  expect(call().ok).toBe(true)
  expect(call({ actorStaff: staff(1, 7) }).ok).toBe(true)
})

test("ED-35 : l'adjoint (ou directeur des études) retire aussi une direction", () => {
  expect(call({ actor: direction({ staffPosition: "deputy" }) }).ok).toBe(true)
})

test("ED-32 : l'éducateur et la secrétaire sont refusés, même anciens, même contre le chef", () => {
  for (const staffPosition of ["educator", "secretary"]) {
    const input = { actor: direction({ staffPosition }), actorStaff: staff(1, 30), target: staff(2, 40, { position: "head" }) }
    expect(call(input), staffPosition).toEqual(forbidden)
  }
})

test("ID-13 : un nouvel arrivant (moins de 7 jours) est refusé", () => {
  expect(call({ actorStaff: staff(1, 2) })).toEqual(forbidden)
  expect(call({ actorStaff: staff(1, 7, { joinedAt: new Date(NOW.getTime() - 7 * DAY + 1000) }) })).toEqual(forbidden)
})

test("ID-14 : soi-même est refusé", () => {
  expect(call({ target: kofi })).toEqual(forbidden)
})

test("ID-15 : une cible d'un autre établissement est introuvable, même pour une secrétaire", () => {
  const target = staff(3, 10, { schoolId: SCHOOL_B })
  expect(call({ target, school: school(SCHOOL_B) })).toEqual(failure("not_found"))
  expect(call({ target, school: school(SCHOOL_B), actor: direction({ staffPosition: "secretary" }) })).toEqual(failure("not_found"))
})

test("ID-16 : un établissement inactif, en brouillon ou introuvable est refusé", () => {
  for (const refused of [school(SCHOOL_A, "inactive"), school(SCHOOL_A, "draft"), null]) {
    expect(call({ school: refused }), refused?.status).toEqual(forbidden)
  }
})

test("un auteur archivé ou sans rattachement est refusé", () => {
  expect(call({ actorStaff: staff(1, 10, { archivedAt: new Date(NOW.getTime() - DAY), archivedById: 99 }) })).toEqual(forbidden)
  expect(call({ actorStaff: null })).toEqual(forbidden)
})

test("le visiteur, l'élève et l'enseignant sont refusés", () => {
  for (const who of [null, actor("student"), actor("teacher", { schoolId: SCHOOL_A })]) {
    expect(call({ actor: who, actorStaff: null }), who?.role).toEqual(forbidden)
  }
})
