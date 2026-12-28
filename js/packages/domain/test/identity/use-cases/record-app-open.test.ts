import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { RecordAppOpenPolicy } from "../../../src/identity/policies/record-app-open-policy.ts"
import { RecordAppOpen } from "../../../src/identity/use-cases/record-app-open.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeEventLog, fakeUsers, granted } from "../fakes.ts"

const NOW = new Date("2026-10-07T08:15:00Z")
/** La panne du stockage que l'appelant déclare récupérable. */
class Unavailable extends Error {}

function setup(failure?: Error) {
  const users = fakeUsers([], {
    markAppOpened: async () => {
      if (failure) throw failure
      return true
    },
  })
  const reports: unknown[] = []
  const log = new FakeEventLog()
  const useCase = new RecordAppOpen({
    users,
    policy: new RecordAppOpenPolicy(),
    clock: fixedClock(NOW),
    reporter: { report: (...report: unknown[]) => void reports.push(report) },
    isRecoverable: (error) => error instanceof Unavailable,
    eventLog: log,
  })
  const record = (by: Actor | null = actor("student", 7), channel?: "pwa" | "android") =>
    useCase.call({ actor: by, ...(channel && { channel }) })
  return { users, reports, log, record }
}

test("une ouverture écrit un app_opened par compte, canal et jour, avec le nom de canal du journal", async () => {
  const { log, record } = setup()
  const student = actor("student", 7, { schoolId: 3 })
  await record(student)
  await record(student)
  await record(student, "android")
  expect(log.events).toMatchObject([
    { name: "app_opened", userId: 7, role: "student", schoolId: 3, dedupKey: "open:7:app:2026-10-07", properties: { channel: "app" } },
    { name: "app_opened", dedupKey: "open:7:android:2026-10-07", properties: { channel: "android" } },
  ])
  expect(log.events).toHaveLength(2)
})

test("un refus ou une panne du stockage n'écrit aucun app_opened, et un journal en panne ne change rien", async () => {
  const refused = setup()
  await refused.record(actor("team", 8, { teamRole: "admin" }))
  expect(refused.log.events).toEqual([])
  const broken = setup(new Unavailable("base indisponible"))
  await broken.record()
  expect(broken.log.events).toEqual([])
  refused.log.failNext = true
  expect(granted(await refused.record())).toBe(true)
})

test.each([
  ["une direction", actor("school_admin", 8, { schoolId: 3 })],
  ["l'équipe", actor("team", 9, { teamRole: "admin" })],
  ["un visiteur", null],
])("%s est refusé : rien n'est daté, et un refus n'est pas signalé", async (_who, by) => {
  const { users, reports, record } = setup()
  expect(codeOf(await record(by))).toBe("forbidden")
  expect(codeOf(await record(by, "android"))).toBe("forbidden")
  expect(users.called).toEqual([])
  expect(reports).toEqual([])
})

test.each<[string, Actor, "pwa" | "android" | undefined, string]>([
  ["l'application web installée est le canal par défaut", actor("student", 7), undefined, "pwa"],
  ["un enseignant est daté de même, sur son seul compte", actor("teacher", 12, { schoolId: 3 }), undefined, "pwa"],
  ["CA-5 : l'application Android a son canal", actor("student", 7), "android", "android"],
  ["le canal pwa peut être nommé", actor("student", 7), "pwa", "pwa"],
])("date le compte de l'acteur à l'heure de l'horloge : %s", async (_title, by, channel, marked) => {
  const { users, reports, record } = setup()
  expect(granted(await record(by, channel))).toBe(true)
  expect(users.received("markAppOpened")).toEqual([{ userId: by.userId, at: NOW, channel: marked }])
  expect(reports).toEqual([])
})

test("une panne du stockage ne lève jamais : rien n'est daté, l'erreur est signalée comme traitée, avec le compte", async () => {
  const error = new Unavailable("base indisponible")
  const { reports, record } = setup(error)
  expect(granted(await record(actor("student", 7), "android"))).toBe(false)
  expect(reports).toEqual([[error, { handled: true, context: { user_id: 7 } }]])
})

test("toute autre erreur est un bogue : ni avalée, ni signalée", async () => {
  const error = new TypeError("undefined is not a function")
  const { reports, record } = setup(error)
  await expect(record()).rejects.toBe(error)
  expect(reports).toEqual([])
})
