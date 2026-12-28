import { describe, expect, test } from "vitest"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { JoinRequest } from "../../../src/school/entities/join-request.ts"
import { JoinSchoolWithCodePolicy } from "../../../src/school/policies/join-school-with-code-policy.ts"
import { LeaveSchoolPolicy } from "../../../src/school/policies/leave-school-policy.ts"
import { SwitchCurrentSchoolPolicy } from "../../../src/school/policies/switch-current-school-policy.ts"
import { failure, success } from "../../../src/shared/result.ts"

const actor = (role = "teacher", schoolId: number | null = 31) =>
  new Actor({ userId: 7, role, teamRole: role === "team" ? "admin" : null, schoolId })
const others = [actor("student"), actor("school_admin"), actor("team"), null]
const forbidden = failure("forbidden")

describe("rejoindre un établissement (ADR-0071 §4.1, 0094 §4.3)", () => {
  const request = new JoinRequest({ id: 1, publicId: "r", teacherId: 7, schoolId: 7, status: "pending", teacherName: "Awa Koné" })
  const call = (who: Actor | null, schoolsCount: number, pendingRequest: JoinRequest | null = null) =>
    new JoinSchoolWithCodePolicy().call({ actor: who, pendingRequest, schoolsCount })

  test("autorise l'enseignant sans établissement, avec un ou avec deux", () => {
    expect(call(actor("teacher", null), 0)).toEqual(success())
    for (const count of [1, 2]) expect(call(actor(), count)).toEqual(success())
  })

  test("ME-04 : refuse un quatrième établissement, en le disant", () => {
    expect(call(actor(), 3)).toEqual(failure("forbidden", { base: ["schools_limit"] }))
  })

  test("refuse l'enseignant qui a une demande en attente", () => {
    expect(call(actor("teacher", null), 0, request)).toEqual(forbidden)
  })

  test("refuse l'élève, la direction, l'équipe et l'anonyme", () => {
    for (const who of others) expect(call(who, 0), who?.role).toEqual(forbidden)
  })
})

describe("quitter un établissement (ADR-0094 §4.3)", () => {
  const call = ({
    who = actor(),
    attached = true,
    schoolsCount = 2,
  }: {
    who?: Actor | null
    attached?: boolean
    schoolsCount?: number
  } = {}) => new LeaveSchoolPolicy().call({ actor: who, attached, schoolsCount })

  test("un enseignant de deux ou trois établissements en quitte un", () => {
    expect(call()).toEqual(success())
    expect(call({ schoolsCount: 3 })).toEqual(success())
  })

  test("ME-15 : jamais le dernier, et le refus le dit", () => {
    expect(call({ schoolsCount: 1 })).toEqual(failure("forbidden", { base: ["last_school"] }))
  })

  test("un établissement qui n'est pas le sien n'existe pas pour lui", () => {
    expect(call({ attached: false, schoolsCount: 1 })).toEqual(failure("not_found"))
  })

  test("élève, direction, équipe et visiteur ne quittent rien", () => {
    for (const who of others) expect(call({ who }), who?.role).toEqual(forbidden)
  })
})

describe("ME-08 : changer d'établissement courant", () => {
  const call = (who: Actor | null, attached: boolean) => new SwitchCurrentSchoolPolicy().call({ actor: who, attached })

  test("vers un établissement auquel il est rattaché, et aucun autre", () => {
    expect(call(actor(), true)).toEqual(success())
    expect(call(actor(), false)).toEqual(forbidden)
  })

  test("élève, direction, équipe et visiteur n'en ont pas", () => {
    for (const who of others) expect(call(who, true), who?.role).toEqual(forbidden)
  })
})
