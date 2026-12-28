import { describe, expect, it } from "vitest"
import { RemittanceInput, type RemittanceInputFields } from "../../../src/billing/dtos/remittance-input.ts"
import { RelayPoint } from "../../../src/billing/entities/relay-point.ts"
import { Remittance } from "../../../src/billing/entities/remittance.ts"
import { ManageBillingPolicy } from "../../../src/billing/policies/manage-billing-policy.ts"
import type { RelayPointRepositoryPort } from "../../../src/billing/ports/relay-point-repository-port.ts"
import type { RemittanceRepositoryPort } from "../../../src/billing/ports/remittance-repository-port.ts"
import { RecordRemittance } from "../../../src/billing/use-cases/record-remittance.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { type Failure, failure, success } from "../../../src/shared/result.ts"
import { DIRECTION, FakeAuditLog, FakeEventLog, FakeTransaction, granted, refusal, STUDENT, stub, TEAM } from "../fakes.ts"

const NOW = new Date("2026-11-13T09:00:00Z")
const clock = fixedClock(NOW)

type Options = { actor?: Actor | null; eventLog?: FakeEventLog; refused?: Failure }

const record = async (fields: RemittanceInputFields = {}, { actor = TEAM, eventLog = new FakeEventLog(), refused }: Options = {}) => {
  const recorded: Remittance[] = []
  const remittances = stub<RemittanceRepositoryPort>({
    record: async (input) => {
      if (refused) return refused
      const remittance = new Remittance({ id: 11, ...input })
      recorded.push(remittance)
      return success(remittance)
    },
  })
  const relayPoints = stub<RelayPointRepositoryPort>({
    find: async ({ publicId }) => (publicId === "pt-awa" ? new RelayPoint({ id: 3, publicId, name: "Awa" }) : null),
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const dto = new RemittanceInput({ relayPointPublicId: "pt-awa", amountXof: "10000", reference: "WAVE-1", ...fields }, clock)
  const policy = new ManageBillingPolicy()
  const useCase = new RecordRemittance({ remittances, relayPoints, auditLog, eventLog, transaction, policy, clock })
  return { result: await useCase.call({ actor, dto }), recorded, audit: auditLog.events, events: eventLog.events, transaction }
}

describe("RecordRemittance", () => {
  it("l'équipe saisit un versement : reçu maintenant par défaut, audit, transaction", async () => {
    const { result, recorded, audit, transaction } = await record()
    expect(result.ok).toBe(true)
    expect(recorded).toEqual([
      new Remittance({
        id: 11,
        relayPointId: 3,
        amountXof: 10_000,
        receivedAt: NOW,
        reference: "WAVE-1",
        reason: null,
        recordedById: 7,
      }),
    ])
    expect(transaction.calls).toBe(1)
    expect(audit).toEqual([
      {
        action: "billing.remittance_recorded",
        actorId: 7,
        at: NOW,
        subjectType: "Remittance",
        subjectId: 11,
        metadata: { relay_point_id: 3, amount_xof: 10_000, reference: "WAVE-1", reason: null },
      },
    ])
  })

  it("un versement négatif avec motif est gardé, signe compris", async () => {
    const { result, events } = await record({ amountXof: "−10 000", reason: "saisi par erreur" })
    const { amountXof, reason } = granted(result)
    expect([amountXof, reason]).toEqual([-10_000, "saisi par erreur"])
    expect(events[0]?.properties).toEqual({ amount_xof: -10_000 })
  })

  it.each<[string, RemittanceInputFields, string]>([
    ["un versement négatif sans motif", { amountXof: "-10000" }, "reason"],
    ["un montant nul", { amountXof: "0" }, "amount_xof"],
    ["un montant absent", { amountXof: "" }, "amount_xof"],
    ["un montant à virgule", { amountXof: "12,5" }, "amount_xof"],
    ["un montant en lettres", { amountXof: "abc" }, "amount_xof"],
    ["sans point relais", { relayPointPublicId: null }, "relay_point_public_id"],
    ["un point relais inconnu", { relayPointPublicId: "inconnu" }, "relay_point_public_id"],
    ["une référence de 61 caractères", { reference: "x".repeat(61) }, "reference"],
    ["une date saisie mais illisible", { receivedAt: "31/13/2026" }, "received_at"],
  ])("%s : invalide, rien n'est écrit", async (_title, fields, attribute) => {
    const { result, recorded, audit, events } = await record(fields)
    const [code, errors] = refusal(result)
    expect([code, Object.keys(errors)]).toEqual(["invalid", [attribute]])
    expect([recorded, audit, events]).toEqual([[], [], []])
  })

  it.each([null, STUDENT, DIRECTION])("refuse tout autre rôle et le visiteur, sans rien écrire", async (actor) => {
    const { result, recorded } = await record({}, { actor })
    expect([refusal(result), recorded]).toEqual([["forbidden", {}], []])
  })

  it("une date absente reste permise : reçu maintenant ; une date saisie est gardée", async () => {
    expect((await record({ receivedAt: "" })).recorded[0]?.receivedAt).toEqual(NOW)
    expect((await record({ receivedAt: "2026-11-01T10:00" })).recorded[0]?.receivedAt).toEqual(new Date("2026-11-01T10:00:00Z"))
  })

  it("un échec du dépôt est rendu tel quel, sans audit", async () => {
    const { result, audit, events } = await record({}, { refused: failure("conflict", { base: ["write_failed"] }) })
    expect(refusal(result)).toEqual(["conflict", { base: ["write_failed"] }])
    expect([audit, events]).toEqual([[], []])
  })

  it("un reversement écrit remittance_recorded avec son montant", async () => {
    const { events } = await record()
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      name: "remittance_recorded",
      dedupKey: "remit:11",
      properties: { amount_xof: 10_000 },
      role: "team",
      userId: 7,
      occurredAt: NOW,
    })
  })

  it("un échec du journal ne bloque pas", async () => {
    const eventLog = new FakeEventLog()
    eventLog.failNext = true
    const { result, events } = await record({}, { eventLog })
    expect([result.ok, events]).toEqual([true, []])
  })
})
