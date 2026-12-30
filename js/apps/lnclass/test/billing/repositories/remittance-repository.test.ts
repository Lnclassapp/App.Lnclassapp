import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, test } from "vitest"
import { RemittanceRepository } from "#server/infrastructure/billing/repositories/remittance-repository.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const repository = new RemittanceRepository()
const setup = async () => {
  const recordedById = (await create("users", { role: "team" })).id
  const relayPointId = (await create("billing_relay_points")).id
  const record = (amountXof: number, { reason = null, at = "2026-11-13T10:00:00Z" }: { reason?: string | null; at?: string } = {}) =>
    repository.record({ relayPointId, amountXof, receivedAt: new Date(at), reference: "WAVE-9", reason, recordedById })
  return { recordedById, relayPointId, record }
}

test(
  "enregistre un versement et rend l'entité",
  inRollback(async () => {
    const { recordedById, relayPointId, record } = await setup()
    const result = await record(5_000)
    expect(result).toMatchObject({
      ok: true,
      value: { amountXof: 5_000, reference: "WAVE-9", recordedById, relayPointId, publicId: expect.stringMatching(/^\w{14}$/) },
    })
  }),
)

test(
  "refuse un montant nul et un point relais inconnu, qui passe d'abord",
  inRollback(async () => {
    const { recordedById, record } = await setup()
    expect(await record(0)).toEqual({ ok: false, code: "invalid", errors: { amount_xof: ["other_than"] } })
    const unknown = { relayPointId: 0, amountXof: 0, receivedAt: new Date(), reference: null, reason: null, recordedById }
    expect(await repository.record(unknown)).toEqual({ ok: false, code: "invalid", errors: { relay_point_id: ["blank"] } })
  }),
)

test(
  "liste du plus récent au plus ancien, ceux de ce point relais seulement",
  inRollback(async () => {
    const { relayPointId, record } = await setup()
    await create("billing_remittances", { amount_xof: 9 })
    await record(1_000, { at: "2026-11-14T00:00:00Z" })
    await record(-1_000, { reason: "erreur", at: "2026-11-15T00:00:00Z" })
    await record(2_000, { at: "2026-11-14T00:00:00Z" })
    expect((await repository.forRelayPoint({ relayPointId })).map((remittance) => remittance.amountXof)).toEqual([-1_000, 2_000, 1_000])
  }),
)
