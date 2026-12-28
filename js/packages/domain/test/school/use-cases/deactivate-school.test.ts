import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { School } from "../../../src/school/entities/school.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { DeactivateSchool } from "../../../src/school/use-cases/deactivate-school.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { direction, FakeAuditLog, FakeTransaction, school, stub, team } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

/** Aucune méthode de suppression : désactiver n'efface rien, ni l'école ni ses classes. */
async function deactivate(publicId: string, { actor = team("field"), refuse = false }: { actor?: Actor; refuse?: boolean } = {}) {
  const updates: School[] = []
  const stored = [school({ sigle: "LCA" }), school({ id: 32, publicId: "sch-old", name: "Ancien lycée", status: "inactive" })]
  const schools = stub<SchoolRepositoryPort>({
    findByPublicId: async (input) => stored.find((row) => row.publicId === input.publicId) ?? null,
    async update({ school: written }) {
      if (refuse) return failure("conflict", { name: ["taken"] })
      updates.push(written)
      return success(written)
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new DeactivateSchool({ schools, auditLog, policy: new ManageSchoolPolicy(), transaction, clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor, publicId }), updates, auditLog, transaction }
}

test("passe l'école au statut inactive, sans rien toucher d'autre, et l'inscrit au journal", async () => {
  const { result, updates, auditLog, transaction } = await deactivate("sch-lca")
  const expected = school({ sigle: "LCA", status: "inactive" })
  expect(updates).toEqual([expected])
  expect(result).toEqual(success(expected))
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "School",
      subjectId: 31,
      metadata: { change: "deactivated", public_id: "sch-lca" },
    },
  ])
})

test("une école déjà inactive : succès sans écriture ni journal", async () => {
  const { result, updates, auditLog } = await deactivate("sch-old")
  expect(result).toMatchObject({ ok: true, value: { status: "inactive" } })
  expect([updates, auditLog.events]).toEqual([[], []])
})

test("une écriture refusée par le dépôt remonte telle quelle, sans journal", async () => {
  const { result, auditLog } = await deactivate("sch-lca", { refuse: true })
  expect(result).toEqual(failure("conflict", { name: ["taken"] }))
  expect(auditLog.events).toEqual([])
})

test.each([
  ["hors de l'équipe : refus", "sch-lca", { actor: direction() }, "forbidden"],
  ["un établissement inconnu", "sch-inconnue", {}, "not_found"],
])("%s, rien n'est écrit", async (_title, publicId, options, code) => {
  const { result, updates, transaction } = await deactivate(publicId, options)
  expect(result).toMatchObject({ ok: false, code })
  expect(updates).toEqual([])
  expect(transaction.calls).toBe(0)
})
