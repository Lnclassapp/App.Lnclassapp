import { expect, test } from "vitest"
import { PushCandidate } from "../../../src/communication/entities/push-candidate.ts"
import type { PushMessage } from "../../../src/communication/entities/push-message.ts"
import { PushMotive } from "../../../src/communication/entities/push-motive.ts"
import { PushSubscription } from "../../../src/communication/entities/push-subscription.ts"
import type { PushDeliveryRepositoryPort } from "../../../src/communication/ports/push-delivery-repository-port.ts"
import type { PushAnswer } from "../../../src/communication/ports/push-gateway-port.ts"
import type { PushMotiveSettingRepositoryPort } from "../../../src/communication/ports/push-motive-setting-repository-port.ts"
import type { PushPreferenceRepositoryPort } from "../../../src/communication/ports/push-preference-repository-port.ts"
import type { PushSubscriptionRepositoryPort } from "../../../src/communication/ports/push-subscription-repository-port.ts"
import { DeliverPushNotifications } from "../../../src/communication/use-cases/deliver-push-notifications.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeEventLog, FakeLogger, FakeReporter, partial, unwrap, utc } from "../fakes.ts"

const NOON = utc(2026, 11, 18, 12, 30)
const SUBSCRIPTION = new PushSubscription({ id: 10, userId: 1, endpoint: "https://push.test/1", p256dh: "p", auth: "a" })

type Row = Parameters<PushDeliveryRepositoryPort["record"]>[0] & { id: number }
type Options = { candidate?: PushCandidate; answer?: PushAnswer; url?: string; isFindBroken?: boolean; eventLog?: FakeEventLog }

async function pass(options: Options = {}) {
  const { answer = "delivered", url = "/", isFindBroken = false, eventLog = new FakeEventLog() } = options
  const messages: PushMessage[] = []
  const rows: Row[] = []
  const reporter = new FakeReporter()
  const variables = { kind: "medal", material: "SVT" }
  const { candidate = new PushCandidate({ userId: 1, motive: "result", objectKey: "result:abc", url, variables }) } = options
  const useCase = new DeliverPushNotifications({
    candidates: { for: async () => [candidate] },
    subscriptions: partial<PushSubscriptionRepositoryPort>({
      forUser: async () => [SUBSCRIPTION],
      recordSuccess: async () => {},
      delete: async () => 1,
      recordFailure: async () => 1,
      resetFailures: async () => {},
    }),
    preferences: partial<PushPreferenceRepositoryPort>({ isTurnedOff: async () => false }),
    settings: partial<PushMotiveSettingRepositoryPort>({ automaticMotives: async () => new Set(PushMotive.ALL) }),
    deliveries: partial<PushDeliveryRepositoryPort>({
      isSent: async () => false,
      sentCount: async () => 0,
      record: async (input) => {
        rows.push({ id: rows.length + 100, ...input })
        return true
      },
      findDelivered: async ({ userId, objectKey }) => {
        if (isFindBroken) throw new Error("base indisponible")
        return rows.find((it) => it.userId === userId && it.objectKey === objectKey && it.status === "delivered") ?? null
      },
    }),
    gateway: {
      deliver: async ({ message }) => {
        messages.push(message)
        return answer
      },
    },
    clock: fixedClock(NOON),
    deliveryEnabled: true,
    eventLog,
    reporter,
    logger: new FakeLogger(),
    translate: (key) => key,
  })
  return {
    tally: unwrap(await useCase.call()),
    events: eventLog.events,
    urls: messages.map(({ url }) => url),
    rows,
    reports: reporter.reports,
  }
}

test("un rappel livré à l'enseignant s'écrit avec son rôle", async () => {
  const candidate = new PushCandidate({
    userId: 1,
    motive: "teacher_assignment",
    objectKey: "t:1",
    url: "/teachers",
    variables: { count: 2 },
  })
  expect((await pass({ candidate })).events).toMatchObject([
    { name: "push_sent", role: "teacher", properties: { motive: "teacher_assignment" } },
  ])
})

test("un envoi livré écrit push_sent : élève, motif, clé push:<id d'envoi>", async () => {
  const { events } = await pass()

  expect(events).toHaveLength(1)
  expect(events).toMatchObject([
    { name: "push_sent", userId: 1, role: "student", dedupKey: "push:100", properties: { motive: "result" }, occurredAt: NOON },
  ])
})

test.each<PushAnswer>(["retry", "gone"])("un envoi non livré (%s) n'écrit rien", async (answer) => {
  const { events, rows } = await pass({ answer })

  expect(events).toEqual([])
  expect(rows).toMatchObject([{ status: answer }])
})

test.each([
  ["/eleve/classe#devoir-ab", "/eleve/classe?push=result%3Aabc#devoir-ab"],
  ["/exercices/x?a=1", "/exercices/x?a=1&push=result%3Aabc"],
])("l'URL %s porte la clé d'envoi, avant l'ancre, sans donnée personnelle", async (url, expected) => {
  expect((await pass({ url })).urls).toEqual([expected])
})

test("un journal en panne ne casse pas l'envoi : le statut est rendu, l'envoi noté", async () => {
  const eventLog = new FakeEventLog()
  eventLog.failNext = true
  const { tally, rows, events } = await pass({ eventLog })

  expect(tally).toEqual({ delivered: 1 })
  expect(rows).toHaveLength(1)
  expect(events).toEqual([])
})

test("une panne de lecture de l'envoi ne casse pas le passage : elle est signalée", async () => {
  const { tally, rows, events, reports } = await pass({ isFindBroken: true })

  expect(events).toEqual([])
  expect(tally).toEqual({ delivered: 1 })
  expect(rows).toHaveLength(1)
  expect(reports.map(({ context }) => context)).toEqual([{ user_id: 1, motive: "result" }])
})
