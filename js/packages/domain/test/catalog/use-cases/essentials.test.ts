import { beforeEach, describe, expect, it } from "vitest"
import type { Essential } from "../../../src/catalog/entities/essential.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import type { EssentialRepositoryPort } from "../../../src/catalog/ports/essential-repository-port.ts"
import { ArchiveEssential } from "../../../src/catalog/use-cases/archive-essential.ts"
import { PublishEssential } from "../../../src/catalog/use-cases/publish-essential.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { FakeAuditLog, FakeTransaction, stub, student, teacher, team } from "../../school/fakes.ts"
import { codeOf, essential, NOW, okValue, outcome } from "../fakes.ts"

let stored: Essential[]
let transitions: [number, string, Date][]
let locked: number[]
let auditLog: FakeAuditLog
let transaction: FakeTransaction

beforeEach(() => {
  stored = [
    essential({ id: 10, slug: "brouillon", status: "draft" }),
    essential({ id: 11, slug: "archivee", status: "archived" }),
    essential({ id: 12, slug: "publiee", status: "published" }),
    essential({ id: 13, slug: "cours-brouillon", status: "draft", courseStatus: "draft" }),
    essential({ id: 14, slug: "cours-archive", status: "archived", courseStatus: "archived" }),
    essential({ id: 15, slug: "publiee-cours-archive", status: "published", courseStatus: "archived" }),
  ]
  transitions = []
  locked = []
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
})

/** Comme le repository : la transition pose le statut ; la fiche relue le porte. Aucune suppression. */
const run = (UseCase: typeof PublishEssential | typeof ArchiveEssential, slug: string, actor: Actor | null = team("content")) => {
  const essentials = stub<EssentialRepositoryPort>({
    findBySlug: async (input) => stored.find((item) => item.slug === input.slug) ?? null,
    lock: async ({ id }) => {
      locked.push(id)
    },
    transition: async ({ id, to, at }) => {
      transitions.push([id, to, at])
      stored = stored.map((item) => (item.id === id ? essential({ ...item, status: to }) : item))
    },
  })
  const deps = { essentials, auditLog, transaction, policy: new ManageContentPolicy(), clock: fixedClock(NOW) }
  return new UseCase(deps).call({ actor, slug })
}

describe("PublishEssential et ArchiveEssential", () => {
  it.each([
    [PublishEssential, "brouillon", "published", 10, "content.published", [10]],
    [PublishEssential, "archivee", "published", 11, "content.published", [11]],
    [ArchiveEssential, "publiee", "archived", 12, "content.archived", []],
    // Une fiche publiée s'archive même si son cours ne l'est plus.
    [ArchiveEssential, "publiee-cours-archive", "archived", 15, "content.archived", []],
  ] as const)(
    "%o : « %s » relue avec le statut %s, inscrite au journal, dans une transaction",
    async (UseCase, slug, to, id, action, locks) => {
      const result = okValue(await run(UseCase, slug))

      expect([result?.slug, result?.status]).toEqual([slug, to])
      expect(transitions).toEqual([[id, to, NOW]])
      expect(auditLog.events).toEqual([{ action, actorId: 7, at: NOW, subjectType: "Essential", subjectId: id, metadata: { slug } }])
      expect(transaction.calls).toBe(1)
      expect(locked).toEqual(locks)
    },
  )

  it.each([
    [PublishEssential, "cours-brouillon", "parent_not_published"], // ADR-0035
    [PublishEssential, "cours-archive", "parent_not_published"],
    [PublishEssential, "publiee", "transition_not_allowed"],
    [ArchiveEssential, "brouillon", "transition_not_allowed"],
    [ArchiveEssential, "archivee", "transition_not_allowed"],
  ] as const)("%o : « %s » est refusée (%s), rien n'est écrit", async (UseCase, slug, reason) => {
    expect(outcome(await run(UseCase, slug))).toEqual(["conflict", { base: [reason] }])
    expect([transitions, auditLog.events, transaction.calls]).toEqual([[], [], 0])
  })

  it.each([PublishEssential, ArchiveEssential])(
    "%o : hors équipe, forbidden, même une fiche inconnue ; en équipe, not_found",
    async (UseCase) => {
      for (const actor of [teacher(), student(), null]) {
        for (const slug of ["brouillon", "publiee", "inconnue"]) expect(codeOf(await run(UseCase, slug, actor))).toBe("forbidden")
      }
      expect(codeOf(await run(UseCase, "inconnue"))).toBe("not_found")
      expect(transitions).toEqual([])
    },
  )
})
