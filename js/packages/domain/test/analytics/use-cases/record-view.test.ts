import { createHash } from "node:crypto"
import { beforeEach, expect, test } from "vitest"
import { RecordUsagePolicy } from "../../../src/analytics/policies/record-usage-policy.ts"
import { RecordView } from "../../../src/analytics/use-cases/record-view.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { director, FakeEventLog, student, teacher, team } from "../fakes.ts"

let eventLog: FakeEventLog
beforeEach(() => {
  eventLog = new FakeEventLog()
})
const view = (input: Partial<Parameters<RecordView["call"]>[0]> = {}) =>
  new RecordView({ eventLog, policy: new RecordUsagePolicy(), clock: fixedClock(new Date("2026-12-09T09:00:00Z")) }).call({
    actor: teacher,
    object: "assignment",
    objectId: "AsSiGnMeNt0001",
    classroomId: 5,
    assignmentId: 42,
    ...input,
  })

test("un suivi de devoir s'écrit une fois par jour, sans l'identifiant de l'objet", async () => {
  for (const _ of [1, 2]) expect(await view()).toEqual({ ok: true, value: true })
  const digest = createHash("sha256").update("8:assignment:AsSiGnMeNt0001:2026-12-09").digest("hex")
  expect(eventLog.sole("followup_viewed")).toMatchObject({
    userId: 8,
    role: "teacher",
    schoolId: 3,
    classroomId: 5,
    dedupKey: `view:${digest}`,
    properties: { object: "assignment", assignment_id: 42 },
  })
})

test("la fiche d'un élève ne porte aucun identifiant, ni d'élève ni de devoir", async () => {
  await view({ actor: director, object: "student", objectId: "StUdEnT0000001", assignmentId: 42 })
  const { role, properties, dedupKey } = eventLog.sole("followup_viewed")
  expect([role, properties]).toEqual(["school_admin", { object: "student" }])
  expect(dedupKey).not.toContain("StUdEnT0000001")
})

test("un objet hors liste est refusé et n'écrit rien", async () => {
  expect(await view({ object: "payment" })).toMatchObject({ ok: false, code: "invalid", errors: { object: ["inclusion"] } })
  expect(eventLog.events).toEqual([])
})

test("un élève, l'équipe ou personne n'écrivent rien, sans erreur", async () => {
  for (const actor of [student, team, null]) expect(await view({ actor })).toEqual({ ok: true, value: false })
  expect(eventLog.events).toEqual([])
})

test("un journal qui échoue ne casse pas la consultation", async () => {
  eventLog.failNext()
  expect(await view()).toEqual({ ok: true, value: true })
})
