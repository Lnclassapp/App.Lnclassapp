import { expect, test } from "vitest"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { SchoolInput } from "../../../src/school/dtos/school-input.ts"
import { Drena } from "../../../src/school/entities/drena.ts"
import type { School } from "../../../src/school/entities/school.ts"
import { ManageSchoolPolicy } from "../../../src/school/policies/manage-school-policy.ts"
import type { DrenaRepositoryPort } from "../../../src/school/ports/drena-repository-port.ts"
import type { SchoolRepositoryPort } from "../../../src/school/ports/school-repository-port.ts"
import { UpdateSchool } from "../../../src/school/use-cases/update-school.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeTransaction, school, stub, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const FORM = { drenaPublicId: "drn-abj1", name: "Lycée Classique", sigle: "LCA", schoolType: "public", status: "active", cycle: "both" }
const DRENAS = [1, 2].map((id) => new Drena({ id, publicId: `drn-abj${id}`, slug: `drena-abidjan-${id}`, name: `Abidjan ${id}` }))

/** Une seule écriture, update, et aucune sur les classes : le use case n'a pas de port des classes. */
async function update(
  form: Partial<Record<keyof typeof FORM | "nationalCode", string>> = {},
  options: { publicId?: string; actor?: Actor } = {},
) {
  const { publicId = "sch-lca", actor = team("field") } = options
  const stored = [school({ sigle: "LCA" }), school({ id: 32, publicId: "sch-lmc", name: "Lycée Moderne", schoolType: "private" })]
  const writes: School[] = []
  const schools = stub<SchoolRepositoryPort>({
    findByPublicId: async (input) => stored.find((row) => row.publicId === input.publicId) ?? null,
    async update({ school: written }) {
      const taken = stored.some((row) => row.id !== written.id && row.drenaId === written.drenaId && row.name === written.name)
      if (taken) return failure("conflict", { name: ["taken"] })
      writes.push(written)
      return success(written)
    },
  })
  const drenas = stub<DrenaRepositoryPort>({
    findByPublicId: async (input) => DRENAS.find((row) => row.publicId === input.publicId) ?? null,
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const deps = { schools, drenas, auditLog, policy: new ManageSchoolPolicy(), transaction, clock: fixedClock(NOW) }
  const result = await new UpdateSchool(deps).call({ actor, publicId, dto: new SchoolInput({ ...FORM, ...form }) })
  return { result, writes, changes: auditLog.events.map(({ metadata }) => metadata?.changes), auditLog, transaction }
}

test("modifie le nom, le sigle, la DRENA, le type, le statut et le cycle ; l'identité de l'école reste", async () => {
  const name = "Lycée Classique d'Abidjan"
  const form = { name, sigle: "LCAb", drenaPublicId: "drn-abj2", schoolType: "mixed", status: "draft", cycle: "first" }
  const { result, writes, auditLog, transaction } = await update(form)
  const expected = school({ name, sigle: "LCAb", drenaId: 2, schoolType: "mixed", status: "draft", cycle: "first" })
  expect(writes).toEqual([expected])
  expect(result).toEqual(success(expected))
  expect(transaction.calls).toBe(1)
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "School",
      subjectId: 31,
      metadata: {
        change: "updated",
        public_id: "sch-lca",
        changes: {
          drena_id: [1, 2],
          name: ["Lycée Classique", name],
          sigle: ["LCA", "LCAb"],
          school_type: ["public", "mixed"],
          status: ["active", "draft"],
          cycle: ["both", "first"],
        },
      },
    },
  ])
})

test("changer le cycle ou le type : seule l'école est écrite, une fois", async () => {
  const { writes, changes } = await update({ cycle: "first", schoolType: "private" })
  expect(writes).toHaveLength(1)
  expect(changes).toEqual([{ school_type: ["public", "private"], cycle: ["both", "first"] }])
})

test("CP-10 : le code national se saisit et se trace au journal (ADR-0063)", async () => {
  const { writes, changes } = await update({ nationalCode: "012 345" })
  expect(writes.map(({ nationalCode }) => nationalCode)).toEqual(["012345"])
  expect(changes).toEqual([{ national_code: [null, "012345"] }])
})

test.each([
  ["hors de l'équipe", { name: "Autre" }, { actor: teacher() }, failure("forbidden")],
  ["un établissement inconnu", {}, { publicId: "new" }, failure("not_found")],
  ["une saisie invalide", { name: "", cycle: "second" }, {}, failure("invalid", { name: ["blank"], cycle: ["inclusion"] })],
  ["une DRENA inconnue", { drenaPublicId: "drn-inconnue" }, {}, failure("invalid", { drena_public_id: ["inclusion"] })],
])("%s : refus, rien n'est écrit", async (_title, form, options, refusal) => {
  const { result, writes, transaction } = await update(form, options)
  expect(result).toEqual(refusal)
  expect(writes).toEqual([])
  expect(transaction.calls).toBe(0)
})

test("le nom d'une autre école de la même DRENA : conflict sur le nom, sans journal", async () => {
  const { result, writes, auditLog } = await update({ name: "Lycée Moderne" })
  expect(result).toEqual(failure("conflict", { name: ["taken"] }))
  expect([writes, auditLog.events]).toEqual([[], []])
})
