import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { DrenaInput } from "../../../src/school/dtos/drena-input.ts"
import { Drena } from "../../../src/school/entities/drena.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../../../src/school/ports/drena-repository-port.ts"
import { UpdateDrena } from "../../../src/school/use-cases/update-drena.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, stub, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const PUBLIC_ID = "abj1abj1abj1ab"

/** Comme la base : update n'écrit que le nom, le slug reste celui de la création. */
async function update(name: string, options: { publicId?: string; actor?: Actor; taken?: string[] } = {}) {
  const { publicId = PUBLIC_ID, actor = team("content"), taken = [] } = options
  const current = new Drena({ id: 12, publicId: PUBLIC_ID, slug: "drena-abidjan-1", name: "Abidjan 1" })
  const updated: Drena[] = []
  const drenas = stub<DrenaRepositoryPort>({
    findByPublicId: async (input) => (input.publicId === PUBLIC_ID ? current : null),
    async update({ drena }) {
      if (taken.includes(drena.name)) return failure("conflict", { name: ["taken"] })
      updated.push(drena)
      return success(drena)
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new UpdateDrena({ drenas, auditLog, transaction, policy: new ManageSchoolPolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor, publicId, dto: new DrenaInput({ name }) }), updated, auditLog, transaction }
}

test("renommer ne change pas le slug, et le changement est journalisé", async () => {
  const { result, updated, auditLog, transaction } = await update(" Abidjan 1  Plateau ")
  expect(result.ok).toBe(true)
  expect(updated.map(({ name, slug }) => [name, slug])).toEqual([["Abidjan 1 Plateau", "drena-abidjan-1"]])
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "Drena",
      subjectId: 12,
      metadata: { change: "drena.updated", name: "Abidjan 1 Plateau", previous_name: "Abidjan 1" },
    },
  ])
})

test.each([
  [
    "refuse un non-membre de l'équipe avant de chercher la DRENA",
    "Abidjan 1 Plateau",
    { publicId: "inconnu", actor: teacher() },
    "forbidden",
  ],
  ["une DRENA inconnue est introuvable", "Abidjan 1 Plateau", { publicId: "inconnu" }, "not_found"],
  ["un nom trop long est invalide", "a".repeat(81), {}, "invalid"],
])("%s, rien n'est écrit", async (_title, name, options, code) => {
  const { result, updated, transaction } = await update(name, options)
  expect(result).toMatchObject({ ok: false, code })
  if (code === "invalid") expect(result).toMatchObject({ errors: { name: [{ code: "too_long", count: 80 }] } })
  expect(updated).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("un nom déjà pris est un conflit sur le nom, sans journal", async () => {
  const { result, auditLog } = await update("Abidjan 2", { taken: ["Abidjan 2"] })
  expect(result).toEqual(failure("conflict", { name: ["taken"] }))
  expect(auditLog.events).toEqual([])
})
