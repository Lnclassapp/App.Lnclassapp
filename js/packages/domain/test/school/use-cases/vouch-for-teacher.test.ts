import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { ReferralRepositoryPort } from "../../../src/identity/ports/referral-repository-port.ts"
import { VouchPolicy } from "../../../src/school/policies/vouch-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { VouchForTeacher } from "../../../src/school/use-cases/vouch-for-teacher.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import {
  FakeAuditLog,
  FakeEventLog,
  FakeJoinRequests,
  FakeTeacherMaterials,
  FakeTransaction,
  joinRequest,
  school,
  stub,
  teacher,
  team,
} from "../fakes.ts"

const NOW = new Date("2026-09-28T12:00:00Z")

/** referred : le collègue a déjà un parrain. */
function setup({ referred = false } = {}) {
  const requests = new FakeJoinRequests(
    joinRequest(),
    joinRequest({ id: 6, publicId: "req-6", teacherId: 42, status: "approved", teacherName: "Yao" }),
  )
  const referrals: unknown[] = []
  const auditLog = new FakeAuditLog()
  const eventLog = new FakeEventLog()
  const teacherMaterials = new FakeTeacherMaterials()
  const transaction = new FakeTransaction()
  const useCase = new VouchForTeacher({
    joinRequests: requests,
    schools: stub<SchoolRepositoryPort>({ findById: async ({ id }) => (id === 31 ? school() : null) }),
    referrals: stub<ReferralRepositoryPort>({
      async recordReferral(input) {
        if (referred) return failure("conflict")
        referrals.push(input)
        return success()
      },
    }),
    auditLog,
    policy: new VouchPolicy(),
    transaction,
    clock: fixedClock(NOW),
    teacherMaterials,
    eventLog,
  })
  const vouch = (publicId = "req-5", actor: Actor = teacher({ schoolId: 31 })) => useCase.call({ actor, publicId })
  return { vouch, requests, referrals, auditLog, eventLog, materials: teacherMaterials.calls, transaction }
}

test("le collègue est rattaché par le garant, qui devient son parrain, journalisé, en une transaction", async () => {
  const { vouch, requests, referrals, auditLog, materials, transaction } = setup()
  expect(await vouch()).toMatchObject({ ok: true, value: { teacherName: "Awa Koné" } })
  expect(requests.writes).toEqual([["approve", 5, 7, "sponsor", NOW]])
  expect(referrals).toEqual([{ referrerId: 7, refereeId: 41, schoolId: 31, source: "sponsor", at: NOW }])
  expect(materials).toEqual([["inherit", 41, 31, null, NOW]])
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "School",
      subjectId: 31,
      metadata: { change: "join_request_vouched", join_request: "req-5", teacher_id: 41 },
    },
  ])
  expect(transaction.calls).toBe(1)
})

test("se porter garant écrit school_joined via request et referral_signup pour le collègue", async () => {
  const { vouch, eventLog } = setup()
  await vouch()
  const colleague = { userId: 41, role: "teacher", schoolId: 31, occurredAt: NOW }
  expect(eventLog.events).toMatchObject([
    { name: "school_joined", ...colleague, dedupKey: "school:41:31", properties: { via: "request" } },
    { name: "referral_signup", ...colleague, dedupKey: "referral:41", properties: { source: "sponsor", inviter_role: "teacher" } },
  ])
})

test("un collègue déjà parrainé garde son parrain, sans referral_signup ; la validation reste", async () => {
  const { vouch, requests, eventLog } = setup({ referred: true })
  expect((await vouch()).ok).toBe(true)
  expect(requests.writes).toEqual([["approve", 5, 7, "sponsor", NOW]])
  expect(eventLog.named("referral_signup")).toEqual([])
})

test("validée entre-temps par l'équipe : le conflict du dépôt, ni parrainage ni journal", async () => {
  const { vouch, requests, referrals, auditLog, eventLog, materials } = setup()
  await requests.approve({ id: 5, decidedById: 1, via: "team", at: NOW })
  requests.staleReads = true
  expect(await vouch()).toMatchObject({ code: "conflict" })
  expect([referrals, auditLog.events, eventLog.events, materials]).toEqual([[], [], [], []])
})

test.each([
  ["m5 : un enseignant d'un autre établissement", "req-5", teacher({ userId: 8, schoolId: 32 }), failure("not_found")],
  ["m5 : l'équipe", "req-5", team("admin", 9), failure("not_found")],
  ["une demande inconnue", "req-0", undefined, failure("not_found")],
  ["une demande déjà traitée", "req-6", undefined, failure("conflict", { base: ["already_decided"] })],
])("%s : refus avant toute transaction, rien n'est écrit", async (_title, publicId, actor, refusal) => {
  const { vouch, requests, auditLog, eventLog, transaction } = setup()
  expect(await vouch(publicId, actor)).toEqual(refusal)
  expect([requests.writes, auditLog.events, eventLog.events]).toEqual([[], [], []])
  expect(transaction.calls).toBe(0)
})

test("un journal d'événements qui échoue ne défait pas la validation", async () => {
  const { vouch, eventLog } = setup()
  eventLog.failNext = true
  expect((await vouch()).ok).toBe(true)
})
