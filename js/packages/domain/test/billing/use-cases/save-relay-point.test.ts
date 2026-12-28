import { describe, expect, it } from "vitest"
import { RelayPointInput, type RelayPointInputFields } from "../../../src/billing/dtos/relay-point-input.ts"
import { RelayPoint } from "../../../src/billing/entities/relay-point.ts"
import { ManageBillingPolicy } from "../../../src/billing/policies/manage-billing-policy.ts"
import type { RelayPointRepositoryPort } from "../../../src/billing/ports/relay-point-repository-port.ts"
import { SaveRelayPoint } from "../../../src/billing/use-cases/save-relay-point.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { type Failure, failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, refusal, STUDENT, stub, TEAM } from "../fakes.ts"

const NOW = new Date("2026-11-08T09:00:00Z")
const VALID: RelayPointInputFields = { name: "Boutique Awa", location: "Près du marché", phone: "0700000000", schoolIds: ["4", "5", "4"] }
const EXISTING = new RelayPoint({ id: 3, publicId: "RelayPoint0001", name: "Ancien", location: "x", phone: "0700000000" })

type Options = {
  actor?: Actor | null
  publicId?: string
  existing?: RelayPoint
  /** Les écoles rendues par le dépôt, ou son refus. */
  kept?: number[]
  refused?: Failure
}

const save = async (fields: RelayPointInputFields, { actor = TEAM, publicId, existing, kept, refused }: Options = {}) => {
  const saved: Parameters<RelayPointRepositoryPort["save"]>[0][] = []
  const relayPoints = stub<RelayPointRepositoryPort>({
    find: async (input) => (existing?.publicId === input.publicId ? existing : null),
    save: async (input) => {
      if (refused) return refused
      saved.push(input)
      const { relayPoint, schoolIds } = input
      return success(new RelayPoint({ ...relayPoint, id: 3, publicId: "RelayPoint0001", schoolIds: kept ?? schoolIds }))
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new SaveRelayPoint({ relayPoints, auditLog, transaction, policy: new ManageBillingPolicy(), clock: fixedClock(NOW) })
  const result = await useCase.call({ actor, dto: new RelayPointInput(fields), publicId: publicId ?? null })
  return { result, saved, audit: auditLog.events, transaction }
}

describe("SaveRelayPoint", () => {
  it("l'équipe crée un point relais rattaché à deux écoles, journalisé", async () => {
    const { result, saved, audit, transaction } = await save(VALID)
    expect(result.ok).toBe(true)
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ schoolIds: [4, 5], relayPoint: { id: null, phone: "07 00 00 00 00", active: true } })
    expect(transaction.calls).toBe(1)
    expect(audit).toEqual([
      {
        action: "billing.relay_point_saved",
        actorId: 7,
        at: NOW,
        subjectType: "RelayPoint",
        subjectId: 3,
        metadata: { change: "created", name: "Boutique Awa", school_ids: [4, 5] },
      },
    ])
  })

  it("une modification garde l'identité du point relais et le dit au journal", async () => {
    const { saved, audit } = await save({ ...VALID, active: "0" }, { publicId: "RelayPoint0001", existing: EXISTING })
    expect(saved[0]?.relayPoint).toMatchObject({ id: 3, publicId: "RelayPoint0001", active: false, name: "Boutique Awa" })
    expect(audit[0]?.metadata?.change).toBe("updated")
  })

  it.each<[string, RelayPointInputFields, Options, string, object]>([
    ["un point relais inconnu", VALID, { publicId: "Inconnu" }, "not_found", {}],
    [
      "nom et lieu vides, téléphone trop court",
      { name: " ", location: "", phone: "123", schoolIds: [] },
      {},
      "invalid",
      { name: ["blank"], location: ["blank"], phone: ["invalid"] },
    ],
    ["un élève", VALID, { actor: STUDENT }, "forbidden", {}],
    ["un échec du dépôt", VALID, { refused: failure("conflict", { base: ["write_failed"] }) }, "conflict", { base: ["write_failed"] }],
  ])("%s : refus, rien n'est écrit ni journalisé", async (_title, fields, options, code, errors) => {
    const { result, saved, audit } = await save(fields, options)
    expect(refusal(result)).toEqual([code, errors])
    expect([saved, audit]).toEqual([[], []])
  })

  it("l'audit garde les écoles rendues par le dépôt, pas la saisie", async () => {
    expect((await save(VALID, { kept: [4] })).audit[0]?.metadata?.school_ids).toEqual([4])
  })
})
