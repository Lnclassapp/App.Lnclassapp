import { expect, test } from "vitest"
import { Membership } from "../../../src/classroom/entities/membership.ts"
import type { MembershipRepositoryPort } from "../../../src/classroom/ports/membership-repository-port.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { IssuePinRecoveryCodePolicy } from "../../../src/identity/policies/issue-pin-recovery-code-policy.ts"
import type { PinRecoveryRepositoryPort } from "../../../src/identity/ports/pin-recovery-repository-port.ts"
import { IssuePinRecoveryCode } from "../../../src/identity/use-cases/issue-pin-recovery-code.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  codeOf,
  digest,
  FakeEventLog,
  FakeTransaction,
  fake,
  fakeAudit,
  fakeTeachings,
  fakeUsers,
  granted,
  later,
  MINUTE,
  user,
} from "../fakes.ts"

const NOW = new Date("2026-09-26T10:00:00Z")
const KEY = "k".repeat(32)
const TEACHER = actor("teacher", 5, { schoolId: 1 })
const TEAM = actor("team", 7, { teamRole: "admin" })
const STUDENT = user("student", 20, { publicId: "stu20", firstName: "Awa", lastName: "Koné" })
const COLLEAGUE = user("teacher", 21, { publicId: "tea21", firstName: "Yao", lastName: "N'Guessan" })
const MEMBER = user("team", 7, { publicId: "team7", teamRole: "content" })
/** La classe 3 est dans l'établissement 1, la classe 8 dans l'établissement 2. */
const SCHOOL_OF = { 3: 1, 8: 2 }

const membership = (classroomId = 3, classroomStatus = "active") =>
  new Membership({ classroomId, studentId: 20, primary: true, joinedAt: NOW, leftAt: null, classroomStatus })

type Options = { by?: Actor | null; target?: string; joined?: Membership | null; taught?: number[]; eventLog?: FakeEventLog }
async function issue({ by = TEACHER, target = "stu20", joined = membership(), taught = [3], eventLog = new FakeEventLog() }: Options = {}) {
  const ports = {
    users: fakeUsers([STUDENT, COLLEAGUE, MEMBER]),
    memberships: fake<MembershipRepositoryPort>({ primaryFor: async ({ studentId }) => (studentId === 20 ? joined : null) }),
    teachings: fakeTeachings({ 5: taught }, SCHOOL_OF),
    pinRecoveries: fake<PinRecoveryRepositoryPort>({ issue: async () => true }),
    auditLog: fakeAudit(),
    transaction: new FakeTransaction(),
    eventLog,
  }
  const useCase = new IssuePinRecoveryCode({ ...ports, policy: new IssuePinRecoveryCodePolicy(), digestKey: KEY, clock: fixedClock(NOW) })
  const result = await useCase.call({ actor: by, targetPublicId: target })
  const expectNothingWritten = () => {
    expect([...ports.pinRecoveries.called, ...ports.auditLog.called]).toEqual([])
    expect(ports.transaction.calls).toBe(0)
    expect(eventLog.events).toEqual([])
  }
  return { ...ports, result, expectNothingWritten }
}

// ADR-0154 §4.2 : pin_reset_requested, sur le compte de celui qui a oublié, canal seul, jamais le code.
test("EV-1 : un code donné écrit pin_reset_requested pour le compte qui a oublié, une fois par jour", async () => {
  const { eventLog } = await issue()
  await issue({ eventLog })
  expect(eventLog.events).toMatchObject([
    {
      name: "pin_reset_requested",
      userId: 20,
      role: "student",
      schoolId: 1,
      dedupKey: "pinreq:20:2026-09-26",
      properties: { channel: "recovery_code" },
    },
  ])
})

test("EV-2 : donné par l'équipe, le même fait sans établissement ; le code n'entre jamais dans le journal", async () => {
  const { result, eventLog } = await issue({ by: TEAM, target: "tea21" })
  expect(eventLog.events).toMatchObject([{ name: "pin_reset_requested", userId: 21, role: "teacher", schoolId: null }])
  expect(JSON.stringify(eventLog.events)).not.toContain(granted(result).code)
})

test("EV-3 : un journal qui échoue n'arrête pas le code", async () => {
  const eventLog = new FakeEventLog()
  eventLog.failNext = true
  expect(codeOf((await issue({ eventLog })).result)).toBe("ok")
  expect(eventLog.events).toEqual([])
})

// Revue de la PR #250, constat 3 (ADR-0094 §10).
test("un enseignant de deux établissements, passé dans A, est refusé pour l'élève de sa classe de B ; revenu dans B, il donne le code", async () => {
  const inB = { joined: membership(8), taught: [3, 8] }
  const inA = await issue(inB)
  expect(codeOf(inA.result)).toBe("forbidden")
  inA.expectNothingWritten()
  expect(codeOf((await issue({ ...inB, by: actor("teacher", 5, { schoolId: 2 }) })).result)).toBe("ok")
})

test("un enseignant donne un code à l'élève d'une classe active qu'il enseigne : haché seul, 15 min, audité", async () => {
  const { result, pinRecoveries, auditLog, transaction } = await issue()
  const { user: target, code, expiresAt } = granted(result)
  expect(target).toBe(STUDENT)
  expect(code).toMatch(/^\d{8}$/)
  expect(expiresAt).toEqual(later(NOW, 15 * MINUTE))
  expect(pinRecoveries.received("issue")).toEqual([{ userId: 20, issuedById: 5, codeDigest: digest(code, KEY), expiresAt, at: NOW }])
  expect(auditLog.received("record")).toEqual([
    { action: "pin.recovery_code_issued", actorId: 5, at: NOW, subjectType: "User", subjectId: 20 },
  ])
  expect(JSON.stringify(auditLog.received("record"))).not.toContain(code)
  expect(transaction.calls).toBe(1)
})

test("chaque code est tiré à part", async () => {
  const codes = await Promise.all(Array.from({ length: 5 }, async () => granted((await issue()).result).code))
  expect(new Set(codes).size).toBeGreaterThan(1)
})

test.each(["stu20", "tea21"])("l'équipe donne un code à tout autre compte (%s), sans lire aucune classe", async (target) => {
  const { result, memberships } = await issue({ by: TEAM, target })
  expect(codeOf(result)).toBe("ok")
  expect(memberships.called).toEqual([])
})

test.each<[string, Options]>([
  ["l'élève d'une autre classe", { taught: [4] }],
  ["l'élève d'une classe archivée", { joined: membership(3, "archived") }],
  ["un élève sans classe", { joined: null }],
  ["un élève quand il n'enseigne aucune classe", { taught: [] }],
])("un enseignant est refusé pour %s", async (_title, options) => {
  const { result, expectNothingWritten } = await issue(options)
  expect(codeOf(result)).toBe("forbidden")
  expectNothingWritten()
})

test("un enseignant est refusé pour un autre adulte, sans lire aucune classe", async () => {
  const { result, memberships } = await issue({ target: "tea21" })
  expect(codeOf(result)).toBe("forbidden")
  expect(memberships.called).toEqual([])
})

test.each<[string, Options, string]>([
  ["l'équipe est refusée sur son propre compte", { by: TEAM, target: "team7" }, "forbidden"],
  ["un élève est refusé partout", { by: actor("student", 20) }, "forbidden"],
  ["un visiteur est refusé partout", { by: null }, "forbidden"],
  ["un compte inconnu est introuvable", { target: "inconnu" }, "not_found"],
])("%s, sans écriture", async (_title, options, code) => {
  const { result, expectNothingWritten } = await issue(options)
  expect(codeOf(result)).toBe(code)
  expectNothingWritten()
})
