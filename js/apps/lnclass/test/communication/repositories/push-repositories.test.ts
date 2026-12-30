import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { PushSubscription } from "@lnclass/domain/communication/entities/push-subscription"
import { afterEach, expect, test, vi } from "vitest"
import { PushPreferenceRepository } from "#server/infrastructure/communication/repositories/push-preference-repository.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { DAY, HOUR, pick, rows, shift, testDatabase } from "./support.ts"

testDatabase()
const subscriptions = new PushSubscriptionRepository()
const preferences = new PushPreferenceRepository()
const NOW = new Date("2026-11-16T12:00:00Z")

const at = (now: Date): void => void vi.useFakeTimers({ toFake: ["Date"], now })
afterEach(() => void vi.useRealTimers())

async function setup() {
  const userId = (await create("users")).id
  const stranger = (await create("users")).id
  const register = (name = "a", changes: Partial<Parameters<PushSubscriptionRepository["register"]>[0]> = {}) =>
    subscriptions.register({ userId, sessionId: null, endpoint: `https://push.example.test/${name}`, p256dh: "k1", auth: "a1", ...changes })
  const session = async () => (await create("sessions", { user_id: userId })).id
  const age = ({ id }: { id: number | null }, dates: { created_at?: Date; updated_at: Date; last_success_at?: Date }) =>
    db().updateTable("push_subscriptions").set(dates).where("id", "=", id).execute()
  const mine = () => subscriptions.forUser({ userId })
  return { userId, stranger, register, session, age, mine }
}

test(
  "register garde l'abonnement, le rend, et n'en garde qu'un par adresse",
  inRollback(async () => {
    const { userId, register, session, mine } = await setup()
    const sessionId = await session()
    at(NOW)
    const first = await register("a", { sessionId })
    expect(first).toEqual(
      new PushSubscription({ id: first.id, userId, sessionId, endpoint: "https://push.example.test/a", p256dh: "k1", auth: "a1" }),
    )
    expect(await mine()).toEqual([first])
    // Sans aucun changement, updated_at bouge quand même : la purge s'y fie.
    at(shift(NOW, HOUR))
    expect((await register("a", { sessionId, p256dh: "k1" })).id).toBe(first.id)
    expect(await rows("push_subscriptions")).toMatchObject([{ created_at: shift(NOW, HOUR), updated_at: shift(NOW, HOUR) }])
    expect((await register("a", { p256dh: "k2" })).p256dh).toBe("k2")
  }),
)

test(
  "une adresse connue change de propriétaire et perd ses échecs",
  inRollback(async () => {
    const { stranger, register, mine } = await setup()
    const { id } = await register()
    await subscriptions.recordFailure({ id: id ?? 0 })
    expect(await register("a", { userId: stranger })).toMatchObject({ id, userId: stranger, failureCount: 0 })
    expect(await mine()).toEqual([])
  }),
)

test(
  "delete, deleteForUser et deleteForSessions comptent ce qu'ils suppriment",
  inRollback(async () => {
    const { userId, stranger, register, session } = await setup()
    const sessionId = await session()
    const [a, b] = [await register("a", { sessionId }), await register("b")]
    const c = await register("c", { userId: stranger })
    expect(await subscriptions.deleteForSessions({ sessionIds: [] })).toBe(0)
    expect(await subscriptions.deleteForSessions({ sessionIds: [sessionId] })).toBe(1)
    expect(await subscriptions.delete({ id: b.id ?? 0 })).toBe(1)
    expect(await subscriptions.delete({ id: a.id ?? 0 })).toBe(0)
    await register()
    expect(await subscriptions.deleteForUser({ userId })).toBe(1)
    expect(pick(await rows("push_subscriptions"), "id")).toEqual([c.id])
    expect(await subscriptions.deleteForSessions({ sessionIds: [sessionId, null] })).toBe(1)
  }),
)

test(
  "compteurs de succès et d'échecs",
  inRollback(async () => {
    const { register, mine } = await setup()
    const id = (await register()).id ?? 0
    expect([await subscriptions.recordFailure({ id }), await subscriptions.recordFailure({ id })]).toEqual([1, 2])
    expect(await subscriptions.recordFailure({ id: 0 })).toBe(0)
    await subscriptions.recordSuccess({ id, at: NOW })
    expect(await mine()).toMatchObject([{ lastSuccessAt: NOW, failureCount: 0 }])
    await subscriptions.recordFailure({ id })
    await subscriptions.resetFailures({ id })
    expect(await mine()).toMatchObject([{ lastSuccessAt: NOW, failureCount: 0 }])
    expect(await subscriptions.recordFailure({ id })).toBe(1)
  }),
)

test(
  "deleteStale : ni succès ni enregistrement depuis la date ; 60 jours pile restent, 61 partent",
  inRollback(async () => {
    const { register, age, mine } = await setup()
    const days = (count: number) => ({ updated_at: shift(NOW, -count * DAY) })
    await age(await register("61"), days(61))
    const kept = [await register("60"), await register("succès"), await register("revu")]
    const [sixty, succeeded, again] = kept
    if (!sixty || !succeeded || !again) throw new Error("abonnements absents")
    await age(sixty, days(60))
    await age(succeeded, { ...days(70), last_success_at: shift(NOW, -2 * DAY) })
    await age(again, { ...days(61), created_at: shift(NOW, -61 * DAY) })
    at(shift(NOW, -DAY))
    await register("revu")
    expect(await subscriptions.deleteStale({ before: shift(NOW, -60 * DAY) })).toBe(1)
    expect(pick(await mine(), "id")).toEqual(pick(kept, "id"))
  }),
)

test(
  "deleteOldestBeyond garde les plus récemment enregistrés de cet élève seul ; à égalité, le dernier créé",
  inRollback(async () => {
    const { userId, stranger, register, age, mine } = await setup()
    const ids: (number | null)[] = []
    for (let index = 0; index < 6; index++) {
      const row = await register(`n${index}`)
      await age(row, { updated_at: shift(NOW, (index < 3 ? -10 : index - 10) * DAY) })
      ids.push(row.id)
    }
    const other = await register("autre", { userId: stranger })
    at(shift(NOW, -HOUR))
    await register("n0")
    expect(await subscriptions.deleteOldestBeyond({ userId, limit: 5 })).toBe(1)
    expect(pick(await mine(), "id")).toEqual(ids.filter((id) => id !== ids[1]))
    expect(await subscriptions.forUser({ userId: stranger })).toEqual([other])
    expect(await subscriptions.deleteOldestBeyond({ userId, limit: 5 })).toBe(0)
  }),
)

test(
  "reattachSession déplace les abonnements d'une session ; deleteForUserExceptSession ne garde que ceux-là",
  inRollback(async () => {
    const { userId, stranger, register, session, mine } = await setup()
    const [old, fresh] = [await session(), await session()]
    const kept = await register("mine", { sessionId: old })
    await register("other", { sessionId: await session() })
    await register("expired")
    const theirs = await register("stranger", { userId: stranger })
    expect(await subscriptions.reattachSession({ fromSessionId: old, toSessionId: fresh })).toBe(1)
    expect(await subscriptions.deleteForUserExceptSession({ userId, sessionId: fresh })).toBe(2)
    expect(await mine()).toMatchObject([{ id: kept.id, sessionId: fresh }])
    expect(await subscriptions.forUser({ userId: stranger })).toEqual([theirs])
  }),
)

test(
  "préférences : couper, rétablir, reporter ; chaque écriture garde l'autre colonne",
  inRollback(async () => {
    const { userId } = await setup()
    const state = async () => [await preferences.isTurnedOff({ userId }), await preferences.invitationPostponedUntil({ userId })]
    const untilTime = shift(NOW, 7 * DAY)
    expect(await state()).toEqual([false, null])
    at(NOW)
    await preferences.postponeInvitation({ userId, untilTime })
    expect(await state()).toEqual([false, untilTime])
    at(shift(NOW, HOUR))
    await preferences.postponeInvitation({ userId, untilTime })
    expect(await rows("push_preferences")).toMatchObject([{ created_at: NOW, updated_at: NOW }])
    await preferences.turnOff({ userId, at: NOW })
    expect(await state()).toEqual([true, untilTime])
    await preferences.turnOn({ userId })
    expect(await state()).toEqual([false, untilTime])
    expect(await rows("push_preferences")).toMatchObject([{ created_at: NOW, updated_at: shift(NOW, HOUR) }])
  }),
)
