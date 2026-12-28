import { describe, expect, it } from "vitest"
import { ActivationCard } from "../../../src/billing/entities/activation-card.ts"
import { ManageBillingPolicy } from "../../../src/billing/policies/manage-billing-policy.ts"
import type { CardRepositoryPort } from "../../../src/billing/ports/card-repository-port.ts"
import { PrintCardBatch } from "../../../src/billing/use-cases/print-card-batch.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeAuditLog, granted, refusal, STUDENT, stub, TEAM } from "../fakes.ts"

const NOW = new Date("2026-11-13T09:00:00Z")
const CARD = new ActivationCard({ id: 1, batchId: 4, relayPointId: 3, serial: 21, code: "K7QHM3XP9TRA" })

const print = async (actor = TEAM, batch = [CARD]) => {
  const cards = stub<CardRepositoryPort>({ cardsOfBatch: async () => batch })
  const auditLog = new FakeAuditLog()
  const useCase = new PrintCardBatch({ cards, auditLog, policy: new ManageBillingPolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor, batchPublicId: "Batch000001" }), audit: auditLog.events }
}

describe("PrintCardBatch", () => {
  it("rend les cartes et écrit l'audit de l'impression, sans aucun code", async () => {
    const { result, audit } = await print()
    expect(granted(result)).toEqual([CARD])
    expect(audit).toEqual([
      {
        action: "billing.card_batch_printed",
        actorId: 7,
        at: NOW,
        subjectType: "CardBatch",
        subjectId: 4,
        metadata: { batch_public_id: "Batch000001", relay_point_id: 3, quantity: 1 },
      },
    ])
    expect(JSON.stringify(audit)).not.toContain("K7QHM3XP9TRA")
  })

  it("refuse un non-équipe sans audit", async () => {
    const { result, audit } = await print(STUDENT)
    expect([refusal(result), audit]).toEqual([["forbidden", {}], []])
  })

  it("un lot sans carte est introuvable, sans audit", async () => {
    const { result, audit } = await print(TEAM, [])
    expect([refusal(result), audit]).toEqual([["not_found", {}], []])
  })
})
