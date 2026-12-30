import { describe, expect, it } from "vitest"
import { Account, type AccountFields } from "../../../src/crm/entities/account.ts"
import { ManageCrmPolicy } from "../../../src/crm/policies/manage-crm-policy.ts"
import type { AccountRepositoryPort } from "../../../src/crm/ports/account-repository-port.ts"
import { AssignOwner } from "../../../src/crm/use-cases/assign-owner.ts"
import { SetStage } from "../../../src/crm/use-cases/set-stage.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, granted, refusal, stub } from "../../billing/fakes.ts"
import { assignable, CONTENT, FIELD } from "../fakes.ts"

const NOW = new Date("2026-11-06T09:00:00Z")
const EARLIER = new Date("2026-11-06T08:59:00Z")
const REFUSED = failure("conflict", { base: ["write_failed"] })

type Options = { current?: Partial<AccountFields>; refused?: boolean }

const world = ({ current, refused = false }: Options) => {
  const saved: Account[] = []
  const accounts = stub<AccountRepositoryPort>({
    findBySchoolId: async ({ schoolId }) => (current ? Account.blank(schoolId).with(current) : null),
    save: async ({ account }) => {
      if (refused) return REFUSED
      saved.push(account)
      return success(account)
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  return {
    saved,
    audit: auditLog.events,
    transaction,
    deps: { accounts, auditLog, transaction, policy: new ManageCrmPolicy(), clock: fixedClock(NOW) },
  }
}

describe("AssignOwner", () => {
  const assign = async (ownerId: number | null, options: Options = {}, actor = FIELD) => {
    const { deps, ...seen } = world(options)
    const useCase = new AssignOwner({ ...deps, assignable: assignable(7, 8) })
    return { ...seen, result: await useCase.call({ actor, schoolId: 31, ownerId }) }
  }

  it("CA-07 : nommer un responsable crée le suivi, garde « Prospect » et se journalise", async () => {
    const { result, saved, audit, transaction } = await assign(7)
    expect(saved).toEqual([new Account({ schoolId: 31, stage: "prospect", ownerId: 7, lostReason: null, stageChangedAt: null })])
    expect(granted(result).isOwned).toBe(true)
    expect(audit).toEqual([
      { action: "crm.owner_changed", actorId: 7, at: NOW, subjectType: "School", subjectId: 31, metadata: { from: null, to: 7 } },
    ])
    expect(transaction.calls).toBe(1)
  })

  it("ne plus avoir de responsable est permis et journalisé", async () => {
    const { saved, audit } = await assign(null, { current: { ownerId: 8 } })
    expect([saved[0]?.ownerId, audit[0]?.metadata]).toEqual([null, { from: 8, to: null }])
  })

  it("l'étape est gardée quand le responsable change", async () => {
    const current = { stage: "lost", lostReason: "price", stageChangedAt: EARLIER } as const
    expect((await assign(8, { current })).saved[0]).toMatchObject({ ...current, ownerId: 8 })
  })

  it("le même responsable n'écrit rien", async () => {
    const { result, saved, audit } = await assign(8, { current: { ownerId: 8 } })
    expect([result.ok, saved, audit]).toEqual([true, [], []])
  })

  it("CA-08 : un membre non attribuable est refusé, le responsable ne change pas", async () => {
    const { result, saved, audit } = await assign(99, { current: { ownerId: 8 } })
    expect([refusal(result), saved, audit]).toEqual([["invalid", { owner_id: ["invalid"] }], [], []])
  })

  it("R2 : une première écriture refusée est rendue telle quelle, sans audit", async () => {
    const { result, audit } = await assign(7, { refused: true })
    expect([result, audit]).toEqual([REFUSED, []])
  })

  it("un membre content est refusé", async () => {
    expect(refusal((await assign(7, {}, CONTENT)).result)).toEqual(["forbidden", {}])
  })
})

describe("SetStage", () => {
  const set = async (stage: string | null, lostReason: string | null = null, options: Options = {}, actor = FIELD) => {
    const { deps, ...seen } = world(options)
    return { ...seen, result: await new SetStage(deps).call({ actor, schoolId: 31, stage, lostReason }) }
  }

  it("CA-07 : une première étape crée le suivi et se journalise, de … à …", async () => {
    const { result, saved, audit, transaction } = await set("demo_done")
    expect(result.ok).toBe(true)
    expect(saved).toEqual([new Account({ schoolId: 31, stage: "demo_done", ownerId: null, lostReason: null, stageChangedAt: NOW })])
    expect(audit).toEqual([
      {
        action: "crm.stage_changed",
        actorId: 7,
        at: NOW,
        subjectType: "School",
        subjectId: 31,
        metadata: { from: "prospect", to: "demo_done", lost_reason: null },
      },
    ])
    expect(transaction.calls).toBe(1)
  })

  it("« Perdue » garde son motif, toute autre étape l'efface", async () => {
    expect((await set("lost", "price")).saved[0]?.lostReason).toBe("price")
    const { saved, audit } = await set("subscribed", "price", { current: { stage: "lost", lostReason: "price" } })
    expect(saved[0]?.lostReason).toBeNull()
    expect(audit[0]?.metadata).toEqual({ from: "lost", to: "subscribed", lost_reason: null })
  })

  it("« Perdue » avec un autre motif s'écrit de nouveau", async () => {
    expect((await set("lost", "network", { current: { stage: "lost", lostReason: "price" } })).saved).toHaveLength(1)
  })

  it.each<[string, string | null, string | null, object]>([
    ["CA-06 : perdue sans motif", "lost", "", { lost_reason: ["blank"] }],
    ["un motif inconnu", "lost", "x", { lost_reason: ["inclusion"] }],
    ["« inscrite », un fait d'usage", "registered", null, { stage: ["inclusion"] }],
    ["« active », un fait d'usage", "active", null, { stage: ["inclusion"] }],
    ["une étape inconnue", "nope", null, { stage: ["inclusion"] }],
    ["aucune étape", null, null, { stage: ["inclusion"] }],
  ])("%s : invalide, rien n'est écrit", async (_title, stage, lostReason, errors) => {
    const { result, saved, audit } = await set(stage, lostReason)
    expect([refusal(result), saved, audit]).toEqual([["invalid", errors], [], []])
  })

  it("la même étape n'écrit rien", async () => {
    const { result, saved, audit } = await set("demo_done", null, { current: { stage: "demo_done", stageChangedAt: EARLIER } })
    expect([granted(result).stageChangedAt, saved, audit]).toEqual([EARLIER, [], []])
  })

  it("le responsable est gardé quand l'étape change", async () => {
    expect((await set("subscribed", null, { current: { ownerId: 9 } })).saved[0]?.ownerId).toBe(9)
  })

  it("R2 : une première écriture refusée est rendue telle quelle, sans audit", async () => {
    const { result, audit } = await set("demo_done", null, { refused: true })
    expect([result, audit]).toEqual([REFUSED, []])
  })

  it("un membre content est refusé", async () => {
    const { result, saved } = await set("demo_done", null, {}, CONTENT)
    expect([refusal(result), saved]).toEqual([["forbidden", {}], []])
  })
})
