import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { DeleteSchool } from "../../../src/school/use-cases/delete-school.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, school, stub, student, team } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

/** L'école 32 a une classe avec un élève, un enseignant ou une assignation. */
async function remove(publicId: string, actor: Actor = team()) {
  let stored = [school({ publicId: "sch-vide", name: "Lycée sans élève" }), school({ id: 32, publicId: "sch-used" })]
  const schools = stub<SchoolRepositoryPort>({
    findByPublicId: async (input) => stored.find((row) => row.publicId === input.publicId) ?? null,
    async deleteIfUnreferenced({ id }) {
      if (id === 32) return failure("conflict", { base: ["referenced"] })
      stored = stored.filter((row) => row.id !== id)
      return success()
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new DeleteSchool({ schools, auditLog, policy: new ManageSchoolPolicy(), transaction, clock: fixedClock(NOW) })
  const result = await useCase.call({ actor, publicId })
  return { result, left: stored.map((row) => row.publicId), auditLog, transaction }
}

test("supprime une école inutilisée, ses classes avec elle, et l'inscrit au journal", async () => {
  const { result, left, auditLog, transaction } = await remove("sch-vide")
  expect(result.ok).toBe(true)
  expect(left).toEqual(["sch-used"])
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "School",
      subjectId: 31,
      metadata: { change: "deleted", public_id: "sch-vide", name: "Lycée sans élève" },
    },
  ])
})

test("une école utilisée : conflict avec la raison, rien n'est supprimé ni journalisé", async () => {
  const { result, left, auditLog } = await remove("sch-used")
  expect(result).toEqual(failure("conflict", { base: ["referenced"] }))
  expect(left).toEqual(["sch-vide", "sch-used"])
  expect(auditLog.events).toEqual([])
})

test.each([
  ["hors de l'équipe : refus", "sch-vide", student(), "forbidden"],
  ["un établissement inconnu", "sch-inconnue", team(), "not_found"],
])("%s, rien n'est supprimé", async (_title, publicId, actor, code) => {
  const { result, left, transaction } = await remove(publicId, actor)
  expect(result).toMatchObject({ ok: false, code })
  expect(left).toHaveLength(2)
  expect(transaction.calls).toBe(0)
})
