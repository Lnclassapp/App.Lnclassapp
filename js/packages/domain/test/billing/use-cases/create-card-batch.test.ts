import { describe, expect, it } from "vitest"
import { CardBatchInput } from "../../../src/billing/dtos/card-batch-input.ts"
import { CardBatch } from "../../../src/billing/entities/card-batch.ts"
import { RelayPoint } from "../../../src/billing/entities/relay-point.ts"
import { ManageBillingPolicy } from "../../../src/billing/policies/manage-billing-policy.ts"
import type { CardRepositoryPort } from "../../../src/billing/ports/card-repository-port.ts"
import type { RelayPointRepositoryPort } from "../../../src/billing/ports/relay-point-repository-port.ts"
import { CreateCardBatch } from "../../../src/billing/use-cases/create-card-batch.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeAuditLog, FakeTransaction, granted, refusal, stub, TEACHER, TEAM } from "../fakes.ts"

const NOW = new Date("2026-11-08T09:00:00Z")
const OUTSIDE = { quantity: [{ code: "in", count: "1..200" }] }

type Options = { actor?: Actor | null; publicId?: string; active?: boolean }

const create = async (quantity: string | number, unitPriceXof: string | number, options: Options = {}) => {
  const { actor = TEAM, publicId = "RelayPoint0001", active = true } = options
  const point = new RelayPoint({ id: 3, publicId: "RelayPoint0001", name: "Awa", active })
  const created: Parameters<CardRepositoryPort["createBatch"]>[0][] = []
  const cards = stub<CardRepositoryPort>({
    createBatch: async (input) => {
      created.push(input)
      return new CardBatch({ id: 5, publicId: "Batch00000001", ...input })
    },
  })
  const relayPoints = stub<RelayPointRepositoryPort>({ find: async (input) => (input.publicId === point.publicId ? point : null) })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const policy = new ManageBillingPolicy()
  const useCase = new CreateCardBatch({ cards, relayPoints, auditLog, transaction, policy, clock: fixedClock(NOW) })
  const result = await useCase.call({ actor, relayPointPublicId: publicId, dto: new CardBatchInput({ quantity, unitPriceXof }) })
  return { result, created, audit: auditLog.events, transaction }
}

describe("CreateCardBatch", () => {
  it("l'équipe crée un lot de 20 cartes à 10 000 F valables jusqu'à la fin de l'offre, journalisé", async () => {
    const { result, created, audit, transaction } = await create("20", "10000")
    expect(granted(result).id).toBe(5)
    expect(created).toEqual([{ relayPointId: 3, quantity: 20, unitPriceXof: 10_000, validUntil: "2027-07-31", createdById: 7, at: NOW }])
    expect(audit).toEqual([
      {
        action: "billing.card_batch_created",
        actorId: 7,
        at: NOW,
        subjectType: "CardBatch",
        subjectId: 5,
        metadata: { relay_point_id: 3, quantity: 20, unit_price_xof: 10_000 },
      },
    ])
    expect(transaction.calls).toBe(1)
  })

  it("un lot offert a un prix de 0", async () => {
    expect(granted((await create(5, 0)).result).unitPriceXof).toBe(0)
  })

  it.each<[string, number, number, Options, string, object]>([
    ["une quantité de 0", 0, 10_000, {}, "invalid", OUTSIDE],
    ["une quantité de 201", 201, 10_000, {}, "invalid", OUTSIDE],
    ["un prix de 500 F", 10, 500, {}, "invalid", { unit_price_xof: ["inclusion"] }],
    ["un point relais inconnu", 5, 0, { publicId: "Inconnu" }, "not_found", {}],
    ["un point relais désactivé", 5, 0, { active: false }, "invalid", { base: ["inactive"] }],
    ["un enseignant", 5, 0, { actor: TEACHER }, "forbidden", {}],
  ])("%s : refus, rien n'est écrit", async (_title, quantity, price, options, code, errors) => {
    const { result, created, audit } = await create(quantity, price, options)
    expect(refusal(result)).toEqual([code, errors])
    expect([created, audit]).toEqual([[], []])
  })
})
