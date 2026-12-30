import { create, inRollback } from "@lnclass/db/testing"
import type { PushDeliveryStatus } from "@lnclass/domain/communication/ports/push-delivery-repository-port"
import { expect, test } from "vitest"
import { PushDeliveryRepository } from "#server/infrastructure/communication/repositories/push-delivery-repository.ts"
import { DAY, HOUR, pick, rows, shift, testDatabase } from "./support.ts"

testDatabase()
const deliveries = new PushDeliveryRepository()
const AT = new Date("2026-11-18T12:00:00Z")

async function setup() {
  const userId = (await create("users")).id
  const record = (status: PushDeliveryStatus, { key = "k", at = AT, motive = "inactive" } = {}) =>
    deliveries.record({ userId, motive, objectKey: key, status, at })
  const isSent = ({ key = "k", motive = "inactive", user = userId } = {}) => deliveries.isSent({ userId: user, motive, objectKey: key })
  const row = async (key: string) => (await rows("push_deliveries")).find(({ object_key }) => object_key === key)
  return { userId, record, isSent, row }
}

test(
  "findDelivered rend l'envoi parti de cet élève, pas celui d'un autre ni un envoi non livré",
  inRollback(async () => {
    const { userId, record, row } = await setup()
    await record("delivered", { key: "a", motive: "result" })
    await record("retry", { key: "b" })
    await create("push_deliveries", { object_key: "c", motive: "inactive", status: "delivered" })
    expect(await deliveries.findDelivered({ userId, objectKey: "a" })).toEqual({ id: (await row("a"))?.id, motive: "result" })
    for (const objectKey of ["b", "c"]) expect(await deliveries.findDelivered({ userId, objectKey })).toBeNull()
  }),
)

test(
  "sentCount compte les envois livrés du jour, ni les autres statuts ni les autres jours",
  inRollback(async () => {
    const { userId, record } = await setup()
    const sent: [string, PushDeliveryStatus, string][] = [
      ["a", "delivered", "2026-11-18T00:00:00Z"],
      ["b", "delivered", "2026-11-18T23:59:00Z"],
      ["c", "failed", "2026-11-18T09:00:00Z"],
      ["d", "retry", "2026-11-18T09:00:00Z"],
      ["e", "delivered", "2026-11-19T00:00:00Z"],
      ["f", "delivered", "2026-11-17T23:59:00Z"],
    ]
    for (const [key, status, at] of sent) await record(status, { key, at: new Date(at) })
    await create("push_deliveries", { motive: "inactive", status: "delivered", sent_at: AT })
    expect(await deliveries.sentCount({ userId, onDate: "2026-11-18" })).toBe(2)
    expect(await deliveries.sentCount({ userId, onDate: "2026-11-20" })).toBe(0)
  }),
)

test(
  "des exercices annoncés ensemble sont une notification ; un autre motif compte chaque envoi, même au même instant",
  inRollback(async () => {
    const { userId, record } = await setup()
    const morning = new Date("2026-11-18T08:00:00Z")
    for (const key of ["a", "b", "c"]) await record("delivered", { key, motive: "assignment_new", at: morning })
    await record("delivered", { key: "d", motive: "assignment_new", at: AT })
    await record("retry", { key: "e", motive: "assignment_new", at: shift(AT, HOUR) })
    for (const key of ["f", "g"]) await record("delivered", { key, motive: "result", at: shift(AT, 2 * HOUR) })

    const onDate = "2026-11-18"
    expect(await deliveries.sentCount({ userId, onDate, motive: "assignment_new" })).toBe(2)
    expect(await deliveries.sentCount({ userId, onDate })).toBe(4)
    expect(await deliveries.lastSentAt({ userId, motive: "assignment_new" })).toEqual(AT)
    expect(await deliveries.lastSentAt({ userId })).toEqual(shift(AT, 2 * HOUR))
    expect(await deliveries.lastSentAt({ userId, motive: "inactive" })).toBeNull()
  }),
)

test.each(["delivered", "gone", "failed"] as const)("%s est définitif : envoyé, rien ne le remplace", (status) =>
  inRollback(async () => {
    const { record, isSent, row } = await setup()
    expect(await record(status)).toBe(true)
    expect(await isSent()).toBe(true)
    expect(await record("delivered", { at: shift(AT, HOUR) })).toBe(false)
    expect(await row("k")).toMatchObject({ status, sent_at: AT })
  })(),
)

test.each(["disabled", "not_configured", "retry"] as const)("%s ne brûle pas le motif : le nouveau statut le remplace", (status) =>
  inRollback(async () => {
    const { record, isSent } = await setup()
    expect(await record(status)).toBe(true)
    expect(await isSent()).toBe(false)
    expect(await record("delivered", { at: shift(AT, HOUR) })).toBe(true)
    expect(await rows("push_deliveries")).toMatchObject([{ status: "delivered", sent_at: shift(AT, HOUR) }])
  })(),
)

test(
  "isSent est propre à l'élève, au motif et à la clé",
  inRollback(async () => {
    const { record, isSent } = await setup()
    await record("delivered")
    expect(await isSent()).toBe(true)
    for (const other of [{ key: "autre" }, { motive: "result" }, { user: (await create("users")).id }])
      expect(await isSent(other)).toBe(false)
  }),
)

test(
  "lastSentAt est le dernier envoi livré de l'élève, null sans envoi parti",
  inRollback(async () => {
    const { userId, record } = await setup()
    expect(await deliveries.lastSentAt({ userId })).toBeNull()
    await record("disabled", { key: "a", at: shift(AT, 5 * HOUR) })
    await record("delivered", { key: "b" })
    await record("delivered", { key: "c", at: shift(AT, -DAY) })
    expect(await deliveries.lastSentAt({ userId })).toEqual(AT)
  }),
)

test(
  "purgeBefore supprime les envois plus anciens et les compte",
  inRollback(async () => {
    const { record } = await setup()
    await record("delivered", { key: "old", at: shift(AT, -91 * DAY) })
    await record("delivered", { key: "new", at: shift(AT, -89 * DAY) })
    expect(await deliveries.purgeBefore({ before: shift(AT, -90 * DAY) })).toBe(1)
    expect(pick(await rows("push_deliveries"), "object_key")).toEqual(["new"])
  }),
)
