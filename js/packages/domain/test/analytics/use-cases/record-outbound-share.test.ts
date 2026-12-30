import { beforeEach, expect, test } from "vitest"
import { RecordUsagePolicy } from "../../../src/analytics/policies/record-usage-policy.ts"
import { RecordOutboundShare } from "../../../src/analytics/use-cases/record-outbound-share.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { director, FakeEventLog, student, teacher, team } from "../fakes.ts"

let eventLog: FakeEventLog
let share: RecordOutboundShare
beforeEach(() => {
  eventLog = new FakeEventLog()
  share = new RecordOutboundShare({ eventLog, policy: new RecordUsagePolicy(), clock: fixedClock(new Date("2026-12-09T09:00:00Z")) })
})
const reminder = { assignmentId: 11, count: 4, classroomId: 5 }

test("chaque relance s'écrit : devoir, nombre d'élèves, canal, sans clé d'unicité", async () => {
  for (const _ of [1, 2]) expect((await share.reminder({ actor: teacher, ...reminder })).ok).toBe(true)
  const event = {
    userId: 8,
    role: "teacher",
    schoolId: 3,
    classroomId: 5,
    dedupKey: null,
    properties: { assignment_id: 11, count: 4, channel: "whatsapp" },
  }
  expect(eventLog.named("reminder_sent")).toMatchObject([event, event])
})

test("le partage de classe par WhatsApp s'écrit une fois par jour", async () => {
  for (const _ of [1, 2]) expect((await share.link({ actor: teacher, kind: "classroom", classroomId: 5 })).ok).toBe(true)
  expect(eventLog.sole("class_link_shared")).toMatchObject({
    dedupKey: "share:8:classroom:whatsapp:2026-12-09",
    classroomId: 5,
    properties: { kind: "classroom", channel: "whatsapp" },
  })
})

test("le partage de l'établissement s'écrit pour la direction", async () => {
  expect((await share.link({ actor: director, kind: "school" })).ok).toBe(true)
  expect(eventLog.sole("class_link_shared").role).toBe("school_admin")
})

test("genre inconnu, élève, direction qui relance ou personne : refusé, rien n'est écrit", async () => {
  expect(await share.link({ actor: teacher, kind: "other" })).toMatchObject({ code: "invalid", errors: { kind: ["inclusion"] } })
  for (const actor of [null, student]) expect(await share.link({ actor, kind: "classroom" })).toMatchObject({ code: "forbidden" })
  for (const actor of [null, director]) expect(await share.reminder({ actor, ...reminder })).toMatchObject({ code: "forbidden" })
  expect(eventLog.events).toEqual([])
})

test("l'équipe passe sans rien écrire", async () => {
  expect((await share.link({ actor: team, kind: "classroom" })).ok).toBe(true)
  expect(eventLog.events).toEqual([])
})

test("un journal qui échoue ne bloque pas la redirection", async () => {
  eventLog.failNext()
  expect((await share.reminder({ actor: teacher, ...reminder })).ok).toBe(true)
})
