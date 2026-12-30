import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { TeacherDeparture } from "../../../src/school/entities/teacher-departure.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../../../src/school/ports/teacher-departure-repository-port.ts"
import { ReviewJoinRequest } from "../../../src/school/use-cases/review-join-request.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure } from "../../../src/shared/result.ts"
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
const DEPARTURE = new TeacherDeparture({
  id: 9,
  teacherId: 41,
  schoolId: 31,
  detachedById: 7,
  detachedAt: NOW,
  reinstatedById: null,
  reinstatedAt: null,
})
/** schoolStatus null : l'établissement n'existe pas. */
type Options = { schoolStatus?: string | null; departed?: boolean; logged?: boolean }

function setup({ schoolStatus = "active", departed = false, logged = true }: Options = {}) {
  const requests = new FakeJoinRequests(
    joinRequest(),
    joinRequest({ id: 6, publicId: "req-6", teacherId: 42, status: "rejected", teacherName: "Yao" }),
  )
  const auditLog = new FakeAuditLog()
  const eventLog = new FakeEventLog()
  const teacherMaterials = new FakeTeacherMaterials()
  const transaction = new FakeTransaction()
  const useCase = new ReviewJoinRequest({
    joinRequests: requests,
    auditLog,
    policy: new ManageSchoolPolicy(),
    transaction,
    clock: fixedClock(NOW),
    teacherMaterials,
    schools: stub<SchoolRepositoryPort>({ findById: async () => (schoolStatus === null ? null : school({ status: schoolStatus })) }),
    departures: stub<TeacherDepartureRepositoryPort>({ openFor: async () => (departed ? DEPARTURE : null) }),
    ...(logged && { eventLog }),
  })
  const review = ({
    publicId = "req-5",
    decision = "approve",
    actor = team("field"),
  }: {
    publicId?: string
    decision?: string
    actor?: Actor | null
  } = {}) => useCase.call({ actor, publicId, decision })
  return { review, requests, auditLog, eventLog, materials: teacherMaterials.calls, transaction }
}
const audited = (change: string) => ({
  action: "school.changed",
  actorId: 7,
  at: NOW,
  subjectType: "School",
  subjectId: 31,
  metadata: { change, join_request: "req-5", teacher_id: 41 },
})

test("valider : l'enseignant est rattaché par la décision, en une transaction, journal et school_joined via request", async () => {
  const { review, requests, auditLog, eventLog, materials, transaction } = setup()
  expect(await review()).toMatchObject({ ok: true, value: { teacherName: "Awa Koné" } })
  expect(requests.writes).toEqual([["approve", 5, 7, "team", NOW]])
  expect(auditLog.events).toEqual([audited("join_request_approved")])
  expect(materials).toEqual([["inherit", 41, 31, null, NOW]])
  expect(transaction.calls).toBe(1)
  expect(eventLog.events).toMatchObject([
    { name: "school_joined", userId: 41, role: "teacher", schoolId: 31, dedupKey: "school:41:31", properties: { via: "request" } },
  ])
})

test("valider sans journal d'événements rattache quand même", async () => {
  const { review, requests } = setup({ logged: false })
  expect((await review()).ok).toBe(true)
  expect(requests.writes).toHaveLength(1)
})

test("refuser : écrit et journalisé, ni matières ni school_joined", async () => {
  const { review, requests, auditLog, eventLog, materials } = setup()
  expect((await review({ decision: "reject" })).ok).toBe(true)
  expect(requests.writes).toEqual([["reject", 5, 7, NOW]])
  expect(auditLog.events).toEqual([audited("join_request_rejected")])
  expect([materials, eventLog.events]).toEqual([[], []])
})

test.each<[string, Options, string]>([
  ["un établissement inactif", { schoolStatus: "inactive" }, "school_inactive"],
  ["un établissement disparu", { schoolStatus: null }, "school_inactive"],
  ["un départ ouvert de cet établissement", { departed: true }, "departure_open"],
])("valider avec %s : conflict, rien n'est écrit (B-015)", async (_title, options, reason) => {
  const { review, requests, auditLog, materials } = setup(options)
  expect(await review()).toEqual(failure("conflict", { base: [reason] }))
  expect([requests.writes, auditLog.events, materials]).toEqual([[], [], []])
})

test("refuser reste possible avec un établissement inactif ou un départ ouvert", async () => {
  expect((await setup({ schoolStatus: null, departed: true }).review({ decision: "reject" })).ok).toBe(true)
})

test("décidée entre-temps par un garant : le conflict du dépôt, sans journal", async () => {
  const { review, requests, auditLog, materials } = setup()
  await requests.approve({ id: 5, decidedById: 9, via: "sponsor", at: NOW })
  requests.writes.length = 0
  requests.staleReads = true
  expect(await review()).toMatchObject({ code: "conflict" })
  expect([requests.writes, auditLog.events, materials]).toEqual([[], [], []])
})

test.each([
  ["une demande déjà traitée", { publicId: "req-6" }, failure("conflict", { base: ["already_decided"] })],
  ["une décision inconnue", { decision: "maybe" }, failure("invalid", { decision: ["inclusion"] })],
  ["une demande inconnue", { publicId: "req-0" }, failure("not_found")],
  ["un enseignant", { actor: teacher({ userId: 8, schoolId: 31 }) }, failure("forbidden")],
  ["un visiteur", { actor: null }, failure("forbidden")],
])("%s : refus avant toute transaction, rien n'est écrit", async (_title, input, refusal) => {
  const { review, requests, auditLog, transaction } = setup()
  expect(await review(input)).toEqual(refusal)
  expect([requests.writes, auditLog.events]).toEqual([[], []])
  expect(transaction.calls).toBe(0)
})
