import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { DrenaInput } from "../../../src/school/dtos/drena-input.ts"
import { Drena } from "../../../src/school/entities/drena.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../../../src/school/ports/drena-repository-port.ts"
import { CreateDrena } from "../../../src/school/use-cases/create-drena.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { direction, FakeAuditLog, FakeTransaction, stub, student, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")

/** Comme la base : le slug est tiré du nom à la création, un nom déjà pris est un conflit. */
async function create(name: string, { actor = team(), taken = [] }: { actor?: Actor | null; taken?: string[] } = {}) {
  const created: Drena[] = []
  const drenas = stub<DrenaRepositoryPort>({
    async create({ drena }) {
      if (taken.includes(drena.name)) return failure("conflict", { name: ["taken"] })
      const saved = new Drena({ id: 12, publicId: "pub12345678901", slug: Drena.slugFor(drena.name), name: drena.name })
      created.push(saved)
      return success(saved)
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const useCase = new CreateDrena({ drenas, auditLog, transaction, policy: new ManageSchoolPolicy(), clock: fixedClock(NOW) })
  return { result: await useCase.call({ actor, dto: new DrenaInput({ name }) }), created, auditLog, transaction }
}

test("l'équipe crée une DRENA : slug tiré du nom, dans une transaction, journalisée", async () => {
  const { result, created, auditLog, transaction } = await create("  Abidjan   1 ")
  expect(result).toMatchObject({ ok: true, value: { name: "Abidjan 1", slug: "drena-abidjan-1" } })
  expect(created).toHaveLength(1)
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "Drena",
      subjectId: 12,
      metadata: { change: "drena.created", name: "Abidjan 1" },
    },
  ])
})

test.each([
  ["le visiteur", null],
  ["l'enseignant", teacher({ schoolId: 1 })],
  ["l'élève", student()],
  ["la direction", direction()],
])("refuse %s, sans rien écrire", async (_role, actor) => {
  const { result, created, auditLog } = await create("Abidjan 1", { actor })
  expect(result).toMatchObject({ ok: false, code: "forbidden" })
  expect([created, auditLog.events]).toEqual([[], []])
})

test("un nom vide est invalide et rien n'est écrit", async () => {
  const { result, created, transaction } = await create(" ")
  expect(result).toMatchObject({ code: "invalid", errors: { name: ["blank"] } })
  expect(created).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("un nom déjà pris est un conflit sur le nom, sans journal", async () => {
  const { result, auditLog } = await create("Abidjan 1", { taken: ["Abidjan 1"] })
  expect(result).toEqual(failure("conflict", { name: ["taken"] }))
  expect(auditLog.events).toEqual([])
})
