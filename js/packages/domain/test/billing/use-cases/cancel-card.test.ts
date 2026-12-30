import { describe, expect, it } from "vitest"
import type { ActivationCardFields } from "../../../src/billing/entities/activation-card.ts"
import { ActivationCard } from "../../../src/billing/entities/activation-card.ts"
import { ManageBillingPolicy } from "../../../src/billing/policies/manage-billing-policy.ts"
import type { CardRepositoryPort } from "../../../src/billing/ports/card-repository-port.ts"
import { CancelCard } from "../../../src/billing/use-cases/cancel-card.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeEventLog, FakeTransaction, refusal, STUDENT, stub, TEACHER, TEAM } from "../fakes.ts"

const NOW = new Date("2026-11-13T09:00:00Z")

type Options = {
  card?: ActivationCardFields
  serial?: number
  reason?: string | null
  actor?: Actor | null
  eventLog?: FakeEventLog
  /** Le dépôt accepte d'annuler une carte activée (cas des événements). */
  accepts?: boolean
}

const cancel = async (options: Options = {}) => {
  const { serial = 21, reason = "perdue", actor = TEAM, eventLog = new FakeEventLog(), accepts = false } = options
  const card = new ActivationCard({ id: 5, publicId: "card-pub-1", serial: 21, relayPointId: 3, ...options.card })
  const cancelled: Parameters<CardRepositoryPort["cancel"]>[0][] = []
  const cards = stub<CardRepositoryPort>({
    findBySerial: async (input) => (input.serial === card.serial ? card : null),
    cancel: async (input) => {
      if (card.isActivated && !accepts) return failure("conflict", { base: ["card_activated"] })
      cancelled.push(input)
      return success(card.with({ state: "cancelled", cancelReason: input.reason }))
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new CancelCard({ cards, auditLog, eventLog, transaction, policy: new ManageBillingPolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor, serial, reason }), cancelled, audit: auditLog.events, events: eventLog.events, transaction }
}

describe("CancelCard", () => {
  it("l'équipe annule une carte remise : motif gardé, audit avec auteur et date, dans une transaction", async () => {
    const { result, cancelled, audit, transaction } = await cancel()
    expect(result.ok).toBe(true)
    expect(cancelled).toEqual([{ cardId: 5, byId: 7, reason: "perdue", at: NOW }])
    expect(transaction.calls).toBe(1)
    expect(audit).toEqual([
      {
        action: "billing.card_cancelled",
        actorId: 7,
        at: NOW,
        subjectType: "ActivationCard",
        subjectId: 5,
        metadata: { serial: 21, reason: "perdue", relay_point_id: 3 },
      },
    ])
  })

  it.each<[string, Options, string, Record<string, string[]>]>([
    ["une carte activée", { card: { state: "activated" } }, "conflict", { base: ["card_activated"] }],
    ["un motif vide", { reason: " " }, "invalid", { reason: ["blank"] }],
    ["un motif trop long", { reason: "x".repeat(201) }, "invalid", { reason: ["too_long"] }],
    ["un numéro inconnu", { serial: 99 }, "not_found", {}],
    ["le visiteur", { actor: null }, "forbidden", {}],
    ["un élève", { actor: STUDENT }, "forbidden", {}],
    ["un enseignant", { actor: TEACHER }, "forbidden", {}],
  ])("%s : refus, rien n'est écrit", async (_title, options, code, errors) => {
    const { result, cancelled, audit, events } = await cancel(options)
    expect(refusal(result)).toEqual([code, errors])
    expect([cancelled, audit, events]).toEqual([[], [], []])
  })

  const ACTIVATED: Options = { card: { state: "activated", priceXof: 10_000, schoolId: 12, studentId: 9 }, accepts: true }

  it("annuler une carte activée de 10 000 F écrit card_cancelled du même montant", async () => {
    const { events } = await cancel(ACTIVATED)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      name: "card_cancelled",
      userId: 7,
      role: "team",
      schoolId: 12,
      occurredAt: NOW,
      dedupKey: "card:card-pub-1:off",
      properties: { price_xof: 10_000 },
    })
  })

  it("annuler une carte jamais activée n'écrit aucun événement", async () => {
    const { result, events } = await cancel({ card: { state: "issued", priceXof: 10_000 } })
    expect([result.ok, events]).toEqual([true, []])
  })

  it("un échec du journal ne fait pas échouer l'annulation", async () => {
    const eventLog = new FakeEventLog()
    eventLog.failNext = true
    expect((await cancel({ ...ACTIVATED, eventLog })).result.ok).toBe(true)
  })
})
