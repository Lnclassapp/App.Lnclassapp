import { beforeEach, expect, test } from "vitest"
import { RecordBrowserEvent, type RecordBrowserEventInput } from "../../../src/analytics/use-cases/record-browser-event.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { director, FakeEventLog, student, teacher, team } from "../fakes.ts"

const clock = fixedClock(new Date("2026-12-02T09:00:00Z"))
/** Les envois remis à l'élève 7 commencent par result:abc. */
const deliveries: ConstructorParameters<typeof RecordBrowserEvent>[0]["deliveries"] = {
  findDelivered: async ({ userId, objectKey }) =>
    userId === 7 && objectKey.startsWith("result:abc") ? { id: 42, motive: "result" } : null,
}
let eventLog: FakeEventLog
beforeEach(() => {
  eventLog = new FakeEventLog()
})
const call = (name: unknown, input: Partial<RecordBrowserEventInput> = {}) =>
  new RecordBrowserEvent({ eventLog, deliveries, clock }).call({ actor: student, ...input, name })

const WRITTEN = { ok: true, value: true }
const NOTHING = { ok: true, value: false }

test("pwa_installed s'écrit une fois sur le compte, plateforme connue ou other", async () => {
  for (const _ of [1, 2]) expect(await call("pwa_installed", { platform: "ios" })).toEqual(WRITTEN)
  await call("pwa_installed", { actor: teacher, platform: "<script>" })
  expect(eventLog.named("pwa_installed")).toMatchObject([
    { userId: 7, role: "student", schoolId: 3, visitorId: null, dedupKey: "install:7", properties: { platform: "ios" } },
    { userId: 8, properties: { platform: "other" } },
  ])
  expect(eventLog.events).toHaveLength(2)
})

test("pwa_installed sans compte s'écrit pour le visiteur du cookie, sans identité", async () => {
  expect(await call("pwa_installed", { actor: null, platform: "android", visitorId: "v-1" })).toEqual(WRITTEN)
  expect(eventLog.sole("pwa_installed")).toMatchObject({ userId: null, role: null, visitorId: "v-1", dedupKey: "install:v:v-1" })
})

test("push_opened s'écrit une fois, avec le motif de l'envoi", async () => {
  for (const _ of [1, 2]) expect(await call("push_opened", { delivery: "result:abc" })).toEqual(WRITTEN)
  expect(eventLog.sole("push_opened")).toMatchObject({ userId: 7, dedupKey: "pushopen:42", properties: { motive: "result" } })
})

test("class_link_shared : la copie et le QR d'un enseignant, une fois par jour chacun", async () => {
  for (const _ of [1, 2]) {
    expect(await call("class_link_shared", { actor: teacher, kind: "classroom", channel: "qr" })).toEqual(WRITTEN)
    expect(await call("class_link_shared", { actor: teacher, kind: "classroom" })).toEqual(WRITTEN)
  }
  expect(eventLog.events).toMatchObject([
    { role: "teacher", dedupKey: "share:8:classroom:qr:2026-12-02", properties: { kind: "classroom", channel: "qr" } },
    { role: "teacher", dedupKey: "share:8:classroom:copy:2026-12-02", properties: { kind: "classroom", channel: "copy" } },
  ])
  expect(eventLog.events).toHaveLength(2)
})

test("class_link_shared : le genre school est écrit pour la direction, copie et QR", async () => {
  await call("class_link_shared", { actor: director, kind: "school" })
  await call("class_link_shared", { actor: director, kind: "school", channel: "qr" })
  expect(eventLog.events.map(({ role, dedupKey }) => [role, dedupKey])).toEqual([
    ["school_admin", "share:9:school:copy:2026-12-02"],
    ["school_admin", "share:9:school:qr:2026-12-02"],
  ])
})

test.each<[string, string, Partial<RecordBrowserEventInput>]>([
  ["installation sans compte ni visiteur", "pwa_installed", { actor: null, platform: "android" }],
  ["ouverture sans acteur", "push_opened", { actor: null, delivery: "result:abc" }],
  ["ouverture de l'envoi d'un autre", "push_opened", { actor: teacher, delivery: "result:abc" }],
  ["envoi inconnu", "push_opened", { delivery: "result:autre" }],
  ["envoi absent", "push_opened", { delivery: null }],
  ["envoi non textuel", "push_opened", { delivery: ["x"] }],
  ["envoi trop long", "push_opened", { delivery: "result:abc".padEnd(121, "a") }],
  ["school par un enseignant", "class_link_shared", { actor: teacher, kind: "school" }],
  ["school en QR par un enseignant", "class_link_shared", { actor: teacher, kind: "school", channel: "qr" }],
  ["copie d'un élève", "class_link_shared", { kind: "classroom" }],
  ["QR d'un élève", "class_link_shared", { kind: "classroom", channel: "qr" }],
  ["copie sans compte", "class_link_shared", { actor: null, kind: "classroom" }],
  ["QR sans compte", "class_link_shared", { actor: null, kind: "classroom", channel: "qr" }],
  ["genre inconnu", "class_link_shared", { actor: teacher, kind: "<script>" }],
  ["canal du serveur", "class_link_shared", { actor: teacher, kind: "classroom", channel: "whatsapp" }],
  ["canal non textuel", "class_link_shared", { actor: teacher, kind: "classroom", channel: ["qr"] }],
  ["équipe, classe", "class_link_shared", { actor: team, kind: "classroom" }],
  ["équipe, classe en QR", "class_link_shared", { actor: team, kind: "classroom", channel: "qr" }],
  ["équipe, établissement", "class_link_shared", { actor: team, kind: "school" }],
  ["équipe, établissement en QR", "class_link_shared", { actor: team, kind: "school", channel: "qr" }],
])("rien n'est écrit, sans erreur : %s", async (_title, name, input) => {
  expect(await call(name, input)).toEqual(NOTHING)
  expect(eventLog.events).toEqual([])
})

test.each([["exercise_completed"], ["active_day"], [""], [null], [["pwa_installed"]]])("le nom %j est refusé", async (name) => {
  expect(await call(name)).toMatchObject({ ok: false, code: "invalid" })
  expect(eventLog.events).toEqual([])
})

test("un échec du journal ne fait pas échouer le geste", async () => {
  eventLog.failNext()
  expect(await call("pwa_installed", { platform: "android" })).toEqual(WRITTEN)
})
