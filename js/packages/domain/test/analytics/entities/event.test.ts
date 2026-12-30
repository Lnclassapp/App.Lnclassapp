import { describe, expect, test } from "vitest"
import { Event, type EventInput, type EventName } from "../../../src/analytics/entities/event.ts"

const AT = new Date("2026-12-02T23:30:00Z")
const build = (overrides: Partial<EventInput> = {}) => new Event({ name: "class_created", occurredAt: AT, properties: {}, ...overrides })
/** Une valeur hors contrat, telle qu'un appelant fautif la passerait. */
const hostile = (overrides: Record<string, unknown>) => () => build(overrides as Partial<EventInput>)

const V2: [EventName, Record<string, string | number | boolean>][] = [
  ["followup_viewed", { object: "assignment" }],
  ["reminder_sent", { assignment_id: 4, count: 3, channel: "whatsapp" }],
  ["class_link_shared", { channel: "copy", kind: "classroom" }],
  ["school_joined", { via: "code" }],
  ["exercise_abandoned", { exercise_id: 9, answered: 2, assigned: true }],
]
const P2: [EventName, Record<string, string | number | boolean>][] = [
  ["correction_opened", { exercise_id: 9, medal: "gold" }],
  ["remediation_assigned", { exercise_id: 9, classroom_id: 4 }],
  ["study_room_created", { kind: "class", size: 3 }],
  ["study_room_joined", { kind: "private", size: 2 }],
  ["study_room_session_completed", { kind: "class", size: 5 }],
  ["study_room_reported", { kind: "class", size: 5 }],
  ["announcement_published", { audience: "teachers", has_audio: false }],
  ["announcement_viewed", { audience: "all", has_audio: true }],
  ["offline_copy_downloaded", { exercise_id: 9 }],
  ["offline_copy_synced", { exercise_id: 9 }],
  ["push_opted_out", { motive: "assignment" }],
  ["pin_reset_requested", { channel: "whatsapp" }],
  ["pin_reset_completed", { channel: "whatsapp" }],
  ["help_requested", { screen: "classroom_home" }],
  ["feature_interest", { feature: "littera" }],
  ["empty_state_seen", { screen: "classroom_home" }],
]

test("les noms sont une liste fermée de 48", () => {
  expect(new Set(Event.NAMES).size).toBe(48)
  expect(Event.NAMES).toEqual(Object.keys(Event.ALLOWED_PROPERTIES))
})

test("un événement valide garde ses champs et en déduit le jour d'Abidjan", () => {
  const fields = {
    name: "exercise_completed",
    userId: 7,
    role: "student",
    schoolId: 3,
    classroomId: 4,
    dedupKey: "done:abc",
    properties: { medal: "gold", score: 9, assigned: true },
  } as const
  expect(build(fields)).toMatchObject({ ...fields, visitorId: null, backfilled: false, occurredOn: "2026-12-02" })
})

test("tard le soir, le jour reste celui d'Abidjan (UTC+0)", () => {
  expect(build({ occurredAt: new Date("2026-12-02T23:59:59Z") }).occurredOn).toBe("2026-12-02")
  expect(build({ occurredAt: new Date("2026-12-03T00:00:00Z") }).occurredOn).toBe("2026-12-03")
})

test("un nom hors liste lève", () => {
  expect(hostile({ name: "page_viewed" })).toThrow(/page_viewed/)
  expect(hostile({ name: "constructor" })).toThrow(/constructor/)
})

test("une propriété non autorisée pour le nom lève", () => {
  expect(hostile({ properties: { medal: "gold" } })).toThrow(/medal/)
})

test("une valeur non scalaire lève", () => {
  for (const page of [["a"], { a: 1 }]) expect(hostile({ name: "visit_landed", properties: { page } })).toThrow(/non scalaire/)
})

test("au-delà de 1 Ko les propriétés lèvent ; <, > et & comptent six octets comme en Rails", () => {
  const page = (text: string) => hostile({ name: "visit_landed", properties: { page: text } })
  expect(page("x".repeat(1100))).toThrow(/1024/)
  expect(page("x".repeat(200))).not.toThrow()
  expect(page("<".repeat(200))).toThrow(/1024/)
})

test("une propriété interdite lève", () => {
  for (const key of ["phone", "name", "code", "ip", "user_agent", "number", "answer", "invitation_code"])
    expect(hostile({ name: "visit_landed", properties: { [key]: "x" } }), key).toThrow(/interdite/)
  expect(Event.FORBIDDEN_PROPERTIES).toContain("phone")
})

test("un rôle hors liste lève, null est anonyme", () => {
  expect(build({ role: null }).role).toBeNull()
  expect(hostile({ role: "parent" })).toThrow(/parent/)
})

test("une clé d'unicité de plus de 80 caractères lève", () => {
  expect(() => build({ dedupKey: "k".repeat(81) })).toThrow(/80/)
  expect(build({ dedupKey: "k".repeat(80) }).dedupKey).toBe("k".repeat(80))
})

test("occurredAt doit être une date et heure", () => {
  expect(hostile({ occurredAt: null })).toThrow(/occurred_at/)
})

test("activeDay construit le marqueur du jour et sa clé", () => {
  expect(Event.activeDay({ userId: 7, role: "student", schoolId: 3, at: new Date("2026-12-02T08:00:00Z") })).toMatchObject({
    name: "active_day",
    dedupKey: "active:7:2026-12-02",
    userId: 7,
    role: "student",
    schoolId: 3,
    properties: {},
  })
})

describe.each([...V2, ...P2])("%s", (name, properties) => {
  test("accepte ses propriétés et refuse les interdites et les inconnues", () => {
    expect(build({ name, role: "student", properties }).properties).toEqual(properties)
    for (const key of ["phone", "number", "name", "first_name", "email", "code", "pin", "ip", "ip_address", "user_agent", "answer", "text"])
      expect(hostile({ name, properties: { [key]: "x" } }), key).toThrow(/interdite/)
    expect(hostile({ name, properties: { destination: "https://wa.me" } })).toThrow(/destination/)
    expect(hostile({ name, properties: { notes: { a: 1 } } })).toThrow(/notes/)
  })
})

test("les seize noms P2 n'ont pas d'autre propriété", () => {
  expect(P2).toHaveLength(16)
  for (const [name, properties] of P2) expect(Event.ALLOWED_PROPERTIES[name], name).toEqual(Object.keys(properties))
})

test("linkShared construit le partage et sa clé du jour", () => {
  const at = new Date("2026-12-02T08:00:00Z")
  expect(Event.linkShared({ userId: 7, role: "teacher", schoolId: 3, kind: "classroom", channel: "copy", at })).toMatchObject({
    name: "class_link_shared",
    dedupKey: "share:7:classroom:copy:2026-12-02",
    properties: { kind: "classroom", channel: "copy" },
  })
})

test("un événement est immuable", () => {
  expect(Object.isFrozen(build())).toBe(true)
  expect(Object.isFrozen(build().properties)).toBe(true)
})
