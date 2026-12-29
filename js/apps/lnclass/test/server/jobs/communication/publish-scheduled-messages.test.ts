import { db } from "@lnclass/db"
import { afterEach, beforeEach, expect, vi } from "vitest"
import { configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import publishScheduledMessages from "#server/jobs/communication/publish-scheduled-messages.job.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { config, withDatabase } from "../../../support/index.ts"
import * as s from "../../api/communication/support.ts"

const time = (hour: number, minute = 0) => new Date(Date.UTC(2026, 9, 1, hour, minute))
let lines: { event?: string }[]
withDatabase()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: time(9) })
  setQueue({ enqueue: async () => true })
  lines = []
  captureLogs((line) => lines.push(JSON.parse(line)))
})
afterEach(() => {
  captureLogs(null)
  setQueue(null)
  configure(null)
  vi.useRealTimers()
})

const runAt = (hour: number, minute: number) => {
  vi.setSystemTime(time(hour, minute))
  return publishScheduledMessages.perform({})
}
const statusOf = async ({ id }: { id: number }) =>
  (await db().selectFrom("messages").select("status").where("id", "=", id).executeTakeFirstOrThrow()).status
async function scheduled() {
  const school = await s.school()
  const kamate = await s.schoolAdmin(school)
  const programmed = (hour: number) => s.message(kamate, { school_id: school.id, status: "scheduled", published_at: time(hour) })
  return { school, kamate, morning: await programmed(10), evening: await programmed(18) }
}

s.check("AN-07 — à 10 h 05, celle de 10 h est publiée et journalisée ; celle de 18 h attend", async () => {
  const { kamate, morning, evening } = await scheduled()
  expect(await runAt(10, 5)).toBe(1)
  expect([await statusOf(morning), await statusOf(evening)]).toEqual(["published", "scheduled"])
  const audits = db().selectFrom("audit_events").select(["actor_id", "subject_id"]).where("action", "=", "message.published")
  expect(await audits.execute()).toEqual([{ actor_id: kamate.id, subject_id: morning.id }])
})

s.check("B-030 — chaque passage journalise son compte, zéro compris", async () => {
  await scheduled()
  await runAt(10, 5)
  await runAt(10, 10)
  expect(lines.filter(({ event }) => event === "scheduled_messages")).toMatchObject([{ published: 1 }, { published: 0 }])
})

s.check("B-043 — celle d'un enseignant est publiée tant qu'il peut écrire, archivée une fois le drapeau éteint", async () => {
  const classroom = await s.classroom()
  const teacher = await s.teacher({ classrooms: [classroom] })
  const programmed = (hour: number) =>
    s.message(teacher, { audience: "classrooms", classrooms: [classroom], status: "scheduled", published_at: time(hour) })
  const [first, second] = [await programmed(10), await programmed(11)]
  const allow = (teacherAnnouncementsEnabled: boolean) =>
    configure({ ...config(), pilotFlags: { ...config().pilotFlags, teacherAnnouncementsEnabled } })
  allow(true)
  await runAt(10, 5)
  allow(false)
  await runAt(11, 5)
  expect([await statusOf(first), await statusOf(second)]).toEqual(["published", "archived"])
})

s.check("toutes les cinq minutes", async () => {
  expect(publishScheduledMessages).toMatchObject({ name: "communication/publish_scheduled_messages", cron: "*/5 * * * *" })
})
