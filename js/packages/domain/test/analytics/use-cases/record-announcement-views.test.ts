import { createHash } from "node:crypto"
import { beforeEach, expect, test } from "vitest"
import { RecordOwnUsagePolicy } from "../../../src/analytics/policies/record-own-usage-policy.ts"
import { type AnnouncementViewCard, RecordAnnouncementViews } from "../../../src/analytics/use-cases/record-announcement-views.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { director, FakeEventLog, student } from "../fakes.ts"

const clock = fixedClock(new Date("2026-12-09T09:00:00Z"))
let eventLog: FakeEventLog
beforeEach(() => {
  eventLog = new FakeEventLog()
})

const card = (publicId: string | null = "AnNoUnCe0000001", flags: Partial<AnnouncementViewCard> = {}): AnnouncementViewCard => ({
  publicId,
  audio: false,
  dismissed: false,
  ...flags,
})
const view = (cards: AnnouncementViewCard[], actor: Actor | null = student) =>
  new RecordAnnouncementViews({ eventLog, policy: new RecordOwnUsagePolicy(), clock }).call({ actor, cards })

test("chaque annonce affichée s'écrit une fois par lecteur, avec la présence d'un audio", async () => {
  const audio = card("AnNoUnCe0000001", { audio: true })
  expect(await view([audio, card("AnNoUnCe0000002")])).toEqual({ ok: true, value: 2 })
  expect(await view([audio])).toEqual({ ok: true, value: 1 })
  const digest = createHash("sha256").update("announcement_viewed:AnNoUnCe0000001:7").digest("hex")
  expect(eventLog.named("announcement_viewed")).toMatchObject([
    { userId: 7, role: "student", schoolId: 3, dedupKey: `ann:${digest}`, properties: { has_audio: true } },
    { properties: { has_audio: false } },
  ])
})

test("une annonce masquée par le lecteur n'est pas ouverte", async () => {
  expect(await view([card(undefined, { dismissed: true })])).toEqual({ ok: true, value: 0 })
  expect(eventLog.events).toEqual([])
})

test("chaque lecteur écrit sous son rôle", async () => {
  await view([card()], director)
  expect(eventLog.sole("announcement_viewed").role).toBe("school_admin")
})

test("un identifiant libre n'est jamais écrit", async () => {
  expect(await view([card(""), card(null), card("Jean 0700000000 ".repeat(20))])).toMatchObject({ ok: true })
  expect(eventLog.events).toEqual([])
})

test("un visiteur est refusé et n'écrit rien", async () => {
  expect(await view([card()], null)).toMatchObject({ ok: false, code: "forbidden" })
  expect(eventLog.events).toEqual([])
})

test("un journal qui échoue ne bloque pas la page", async () => {
  eventLog.failNext()
  expect((await view([card()])).ok).toBe(true)
})
