import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { Drena } from "../../../src/school/entities/drena.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../../../src/school/ports/drena-repository-port.ts"
import { DeleteDrena } from "../../../src/school/use-cases/delete-drena.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, stub, student, team } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const DRENA = new Drena({ id: 12, publicId: "abj1abj1abj1ab", slug: "drena-abidjan-1", name: "Abidjan 1" })

/** Comme la base : une DRENA qui a des établissements ne se supprime pas (ADR-0036), aucune cascade. */
async function remove(options: { publicId?: string; actor?: Actor; withSchools?: boolean } = {}) {
  const { publicId = DRENA.publicId, actor = team(), withSchools = false } = options
  const deleted: number[] = []
  const drenas = stub<DrenaRepositoryPort>({
    findByPublicId: async (input) => (input.publicId === DRENA.publicId ? DRENA : null),
    async delete({ id }) {
      if (withSchools) return failure("conflict", { base: ["has_schools"] })
      deleted.push(id)
      return success()
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new DeleteDrena({ drenas, auditLog, transaction, policy: new ManageSchoolPolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor, publicId }), deleted, auditLog, transaction }
}

test("supprime une DRENA sans établissement, la renvoie et journalise la suppression", async () => {
  const { result, deleted, auditLog, transaction } = await remove()
  expect(result).toEqual(success(DRENA))
  expect(deleted).toEqual([12])
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "Drena",
      subjectId: 12,
      metadata: { change: "drena.deleted", name: "Abidjan 1" },
    },
  ])
})

test("une DRENA qui a des établissements est refusée avec la raison, sans journal", async () => {
  const { result, auditLog } = await remove({ withSchools: true })
  expect(result).toEqual(failure("conflict", { base: ["has_schools"] }))
  expect(auditLog.events).toEqual([])
})

test.each([
  ["un non-membre de l'équipe est refusé", { actor: student() }, "forbidden"],
  ["une DRENA inconnue est introuvable", { publicId: "inconnu" }, "not_found"],
])("%s", async (_title, options, code) => {
  const { result, deleted, transaction } = await remove(options)
  expect(result).toMatchObject({ ok: false, code })
  expect(deleted).toEqual([])
  expect(transaction.calls).toBe(0)
})
