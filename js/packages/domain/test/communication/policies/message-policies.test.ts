import { describe, expect, test } from "vitest"
import type { MessageStatus } from "../../../src/communication/entities/message.ts"
import { DismissPolicy } from "../../../src/communication/policies/dismiss-policy.ts"
import { ManageOwnPolicy } from "../../../src/communication/policies/manage-own-policy.ts"
import { PushSubscriptionPolicy } from "../../../src/communication/policies/push-subscription-policy.ts"
import { ReadFilePolicy } from "../../../src/communication/policies/read-file-policy.ts"
import { WithdrawPolicy } from "../../../src/communication/policies/withdraw-policy.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { actor, announcement, outcome } from "../builders.ts"

const AUTHOR = 7
const SCHOOL = 10
const OTHER_SCHOOL = 11
type Role = Actor["role"]
const team = actor("team", { teamRole: "admin" })
const direction = actor("school_admin", { schoolId: SCHOOL })
const status = (value: MessageStatus) => announcement({ status: value })

describe("masquer une annonce", () => {
  const call = (someone: Actor | null, { readable = true, authorRole = "teacher" }: { readable?: boolean; authorRole?: Role } = {}) =>
    outcome(new DismissPolicy().call({ actor: someone, readable, authorRole }))

  test.each(["student", "teacher"] as const)("AN-12, AN-13 — %s masque ce qu'il lit, sauf une annonce officielle", (role) => {
    expect(call(actor(role))).toBe("ok")
    expect(call(actor(role), { authorRole: "team" })).toBe("ok")
    expect(call(actor(role), { authorRole: "school_admin" })).toBe("forbidden")
    expect(call(actor(role), { readable: false })).toBe("forbidden")
  })
  test("ni la direction, ni l'équipe, ni un visiteur ne masquent", () => {
    expect([direction, team, null].map((someone) => call(someone))).toEqual(["forbidden", "forbidden", "forbidden"])
  })
})

describe("gérer sa propre annonce", () => {
  const call = (someone: Actor | null, message: ReturnType<typeof announcement> | null = announcement()) =>
    outcome(new ManageOwnPolicy().call({ actor: someone, message }))
  const author = (role: Role, schoolId = SCHOOL) => actor(role, { userId: AUTHOR, schoolId })

  test.each(["draft", "scheduled", "published"] as const)("son auteur gère : %s", (value) => {
    expect(call(author("school_admin"), status(value))).toBe("ok")
  })
  test.each(["school_admin", "team", "teacher"] as const)("AN-15 — un autre auteur (%s) : introuvable", (role) => {
    expect(call(actor(role, { userId: 99, schoolId: SCHOOL }))).toBe("not_found")
  })
  test("visiteur ou annonce inconnue : introuvable", () => {
    expect(call(null)).toBe("not_found")
    expect(call(author("teacher"), null)).toBe("not_found")
  })
  test("AN-19 — archivée ou retirée : figée pour son auteur, introuvable pour un autre", () => {
    expect(call(author("teacher"), status("archived"))).toBe("conflict")
    expect(call(author("teacher"), status("withdrawn"))).toBe("conflict")
    expect(call(actor("team", { userId: 99 }), status("archived"))).toBe("not_found")
  })
  test("MET-4 — l'enseignant, depuis un autre de ses établissements : introuvable", () => {
    expect(call(author("teacher", OTHER_SCHOOL))).toBe("not_found")
    expect(call(author("teacher", OTHER_SCHOOL), status("archived"))).toBe("not_found")
    expect(call(author("teacher"))).toBe("ok")
  })
})

describe("servir un fichier", () => {
  const call = (
    someone: Actor | null,
    message = announcement(),
    { readable = false, authorRole = "teacher" }: { readable?: boolean; authorRole?: Role } = {},
  ) => outcome(new ReadFilePolicy().call({ actor: someone, message, readable, authorRole }))

  test("AN-09 — un lecteur de l'annonce", () => {
    expect(call(actor("student"), announcement(), { readable: true })).toBe("ok")
    expect(call(actor("teacher"), announcement(), { readable: true, authorRole: "team" })).toBe("ok")
  })
  test("AN-09, AN-19 — son auteur, dans tout état", () => {
    const own = (role: Role) => actor(role, { userId: AUTHOR })
    expect(call(own("teacher"), status("draft"))).toBe("ok")
    expect(call(own("teacher"), status("archived"))).toBe("ok")
    expect(call(own("team"), status("withdrawn"), { authorRole: "team" })).toBe("ok")
  })
  test.each([
    ["scheduled", "ok"],
    ["published", "ok"],
    ["draft", "not_found"],
    ["archived", "not_found"],
    ["withdrawn", "not_found"],
  ] as const)("B-032, AN-19 — qui modère, annonce %s : %s", (value, expected) => {
    expect(call(team, status(value), { authorRole: "school_admin" })).toBe(expected)
    expect(call(direction, status(value))).toBe(expected)
  })
  test("hors de ses droits : introuvable", () => {
    expect(call(actor("student"))).toBe("not_found")
    expect(call(actor("teacher", { userId: 2, schoolId: SCHOOL }))).toBe("not_found")
    expect(call(actor("school_admin", { schoolId: OTHER_SCHOOL }))).toBe("not_found")
    expect(call(direction, announcement(), { authorRole: "team" })).toBe("not_found")
    expect(call(direction, announcement(), { authorRole: "school_admin" })).toBe("not_found")
    expect(call(null, announcement(), { readable: true })).toBe("not_found")
  })
})

describe("retirer une annonce", () => {
  const call = (someone: Actor | null, message: ReturnType<typeof announcement> | null = announcement(), authorRole: Role = "teacher") =>
    outcome(new WithdrawPolicy().call({ actor: someone, message, authorRole }))

  test("AN-16 — l'équipe : celle d'un enseignant, d'une direction, d'un autre membre de l'équipe", () => {
    expect(call(team)).toBe("ok")
    expect(call(team, announcement({ authorId: 50, schoolId: OTHER_SCHOOL }), "school_admin")).toBe("ok")
    expect(call(team, announcement({ authorId: 60, schoolId: null }), "team")).toBe("ok")
  })
  test.each([
    ["scheduled", "ok"],
    ["published", "ok"],
    ["draft", "conflict"],
    ["archived", "conflict"],
    ["withdrawn", "conflict"],
  ] as const)("AN-16, AN-17, B-029 — annonce %s : %s", (value, expected) => {
    expect(call(team, status(value))).toBe(expected)
    expect(call(direction, status(value))).toBe(expected)
  })
  test("AN-17 — hors de ses droits : introuvable, même figée", () => {
    const elsewhere = actor("school_admin", { schoolId: OTHER_SCHOOL })
    expect(call(elsewhere)).toBe("not_found")
    expect(call(elsewhere, status("withdrawn"))).toBe("not_found")
    expect(call(direction, announcement({ authorId: 60, schoolId: null }), "team")).toBe("not_found")
    expect(call(direction, announcement({ authorId: 50 }), "school_admin")).toBe("not_found")
    expect(call(actor("teacher", { userId: 41, schoolId: SCHOOL }))).toBe("not_found")
    expect(call(actor("teacher", { userId: AUTHOR, schoolId: SCHOOL }))).toBe("not_found")
    expect(call(actor("student", { schoolId: SCHOOL }))).toBe("not_found")
    expect(call(null)).toBe("not_found")
    expect(call(team, null)).toBe("not_found")
  })
  test("l'équipe ne retire pas la sienne : retirer n'est pas gérer", () => {
    expect(call(actor("team", { userId: 60 }), announcement({ authorId: 60, schoolId: null }), "team")).toBe("not_found")
  })
})

describe("agir sur ses notifications", () => {
  const user = { id: 5, isAnonymized: false }
  const student = actor("student", { userId: 5 })
  test.each<[string, Actor | null, typeof user | null, string]>([
    ["un élève sur lui-même", student, user, "ok"],
    ["un enseignant sur lui-même", actor("teacher", { userId: 5 }), user, "ok"],
    ["un enseignant sur un autre compte", actor("teacher", { userId: 5 }), { ...user, id: 6 }, "forbidden"],
    ["une direction", actor("school_admin", { userId: 5 }), user, "forbidden"],
    ["l'équipe", actor("team", { userId: 5 }), user, "forbidden"],
    ["un visiteur", null, user, "forbidden"],
    ["un compte absent", student, null, "forbidden"],
    ["un élève anonymisé", student, { ...user, isAnonymized: true }, "forbidden"],
    ["un autre compte", student, { ...user, id: 6 }, "forbidden"],
  ])("%s", (_, someone, account, expected) => {
    expect(outcome(new PushSubscriptionPolicy().call({ actor: someone, user: account }))).toBe(expected)
  })
})
