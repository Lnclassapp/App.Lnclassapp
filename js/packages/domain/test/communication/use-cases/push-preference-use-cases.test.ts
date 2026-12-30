import { beforeEach, expect, test } from "vitest"
import { PushSubscriptionPolicy } from "../../../src/communication/policies/push-subscription-policy.ts"
import type { PushPreferenceRepositoryPort } from "../../../src/communication/ports/push-preference-repository-port.ts"
import type { PushSubscriptionRepositoryPort } from "../../../src/communication/ports/push-subscription-repository-port.ts"
import { PostponePushInvitation } from "../../../src/communication/use-cases/postpone-push-invitation.ts"
import { TurnOffPush } from "../../../src/communication/use-cases/turn-off-push.ts"
import { TurnOnPush } from "../../../src/communication/use-cases/turn-on-push.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, DAY, FakeEventLog, partial, pushUsers, utc } from "../fakes.ts"

const NOW = utc(2026, 11, 16, 12)
const IN_A_WEEK = new Date(NOW.getTime() + 7 * DAY)
const STUDENT = actor("student", 5)
const TEACHER = actor("teacher", 6)

/** Ce qui a été écrit, dans l'ordre : préférence, puis abonnements des sessions coupées. */
let calls: unknown[]
let eventLog: FakeEventLog
beforeEach(() => {
  calls = []
  eventLog = new FakeEventLog()
})

const deps = {
  users: pushUsers,
  preferences: partial<PushPreferenceRepositoryPort>({
    turnOff: async ({ userId, at }) => void calls.push(["turnOff", userId, at]),
    turnOn: async ({ userId }) => void calls.push(["turnOn", userId]),
    postponeInvitation: async ({ userId, untilTime }) => void calls.push(["postpone", userId, untilTime]),
  }),
  policy: new PushSubscriptionPolicy(),
}
const subscriptions = partial<PushSubscriptionRepositoryPort>({
  deleteForSessions: async ({ sessionIds }) => calls.push(["sessions", ...sessionIds]),
})
const clock = fixedClock(NOW)
const turnOff = async (by: Actor | null) =>
  codeOf(await new TurnOffPush({ ...deps, subscriptions, clock, eventLog }).call({ actor: by, sessionId: 9 }))
const turnOn = async (by: Actor | null) => codeOf(await new TurnOnPush(deps).call({ actor: by }))
const postpone = async (by: Actor | null) => codeOf(await new PostponePushInvitation({ ...deps, clock }).call({ actor: by }))

test("« Couper » marque l'élève et supprime l'abonnement de la session courante seule", async () => {
  expect(await turnOff(STUDENT)).toBe("ok")
  expect(calls).toEqual([
    ["turnOff", 5, NOW],
    ["sessions", 9],
  ])
})

test("EV-1 : « Couper » écrit push_opted_out pour l'élève, sans motif, une fois par jour", async () => {
  await turnOff(STUDENT)
  await turnOff(STUDENT)

  expect(eventLog.events).toHaveLength(1)
  expect(eventLog.events).toMatchObject([
    { name: "push_opted_out", userId: 5, role: "student", dedupKey: "optout:5:2026-11-16", properties: {} },
  ])
})

test("l'enseignant coupe et réactive ses rappels ; la coupure s'écrit avec son rôle", async () => {
  expect([await turnOff(TEACHER), await turnOn(TEACHER)]).toEqual(["ok", "ok"])
  expect(calls).toEqual([
    ["turnOff", 6, NOW],
    ["sessions", 9],
    ["turnOn", 6],
  ])
  expect(eventLog.events).toMatchObject([{ name: "push_opted_out", userId: 6, role: "teacher" }])
})

test("EV-2 : un refus, « Réactiver » et « Plus tard » n'écrivent aucun événement ; un journal en échec n'arrête pas la coupure", async () => {
  await turnOff(actor("team", 8))
  await turnOn(STUDENT)
  await postpone(STUDENT)
  expect(eventLog.events).toEqual([])

  eventLog.failNext = true
  expect(await turnOff(STUDENT)).toBe("ok")
  expect(eventLog.events).toEqual([])
  expect(calls).toEqual([
    ["turnOn", 5],
    ["postpone", 5, IN_A_WEEK],
    ["turnOff", 5, NOW],
    ["sessions", 9],
  ])
})

test("« Réactiver » efface la coupure", async () => {
  expect(await turnOn(STUDENT)).toBe("ok")
  expect(calls).toEqual([["turnOn", 5]])
})

test("« Plus tard » masque l'invitation sept jours", async () => {
  expect(await postpone(STUDENT)).toBe("ok")
  expect(calls).toEqual([["postpone", 5, IN_A_WEEK]])
})

test.each<[string, Actor | null]>([
  ["une direction", actor("school_admin", 7)],
  ["l'équipe", actor("team", 8)],
  ["un visiteur", null],
])("%s est refusé par les trois cas d'usage, rien n'est écrit", async (_case, by) => {
  expect([await turnOff(by), await turnOn(by), await postpone(by)]).toEqual(["forbidden", "forbidden", "forbidden"])
  expect(calls).toEqual([])
})
