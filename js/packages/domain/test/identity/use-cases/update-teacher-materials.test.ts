import { expect, test } from "vitest"
import { Material } from "../../../src/catalog/entities/material.ts"
import type { TaxonomyRepositoryPort } from "../../../src/catalog/ports/taxonomy-repository-port.ts"
import { TeacherMaterialsInput } from "../../../src/identity/dtos/teacher-materials-input.ts"
import { ManageOwnMaterialsPolicy } from "../../../src/identity/policies/manage-own-materials-policy.ts"
import { UpdateTeacherMaterials } from "../../../src/identity/use-cases/update-teacher-materials.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeTransaction, fake, fakeAudit, fakeMaterials, granted, refusal } from "../fakes.ts"

const NOW = new Date("2026-10-16T09:00:00Z")
const MATERIALS = [
  new Material({ id: 5, slug: "physique-chimie", name: "Physique-Chimie", shortname: "PC", category: "science" }),
  new Material({ id: 6, slug: "svt", name: "SVT", shortname: "SVT", category: "science" }),
  new Material({ id: 7, slug: "mathematiques", name: "Mathématiques", shortname: "Maths", category: "science" }),
  new Material({ id: 8, slug: "francais", name: "Français", shortname: "Fr", category: "literature" }),
]

async function update(slugs: string[], { by = actor("teacher", 50, { schoolId: 31 }), detached = [] as string[] } = {}) {
  const taxonomy = fake<TaxonomyRepositoryPort>({
    findMaterial: async ({ slug }) => MATERIALS.find((material) => material.slug === slug) ?? null,
  })
  const ports = {
    taxonomy,
    teacherMaterials: fakeMaterials({ "50/31": [5, 6], "50/32": [6] }, detached),
    auditLog: fakeAudit(),
    transaction: new FakeTransaction(),
  }
  const useCase = new UpdateTeacherMaterials({ ...ports, policy: new ManageOwnMaterialsPolicy(), clock: fixedClock(NOW) })
  const result = await useCase.call({ actor: by, dto: new TeacherMaterialsInput({ materialSlugs: slugs }), ip: "1.2.3.4" })
  const expectNothingWritten = () => {
    expect(ports.teacherMaterials.received("replace")).toEqual([])
    expect(ports.auditLog.called).toEqual([])
    expect(ports.transaction.calls).toBe(0)
  }
  return { ...ports, result, expectNothingWritten }
}

test("EPM-04 : une troisième matière s'ajoute après les autres, dans l'établissement courant seulement, et s'audite", async () => {
  const { result, teacherMaterials, auditLog, transaction } = await update(["physique-chimie", "svt", "mathematiques"])
  granted(result)
  expect(teacherMaterials.received("replace")).toEqual([{ teacherId: 50, schoolId: 31, materialIds: [5, 6, 7], at: NOW }])
  expect(await teacherMaterials.materialIdsFor({ teacherId: 50, schoolId: 32 })).toEqual([6])
  const metadata = { school_id: 31, from: [5, 6], to: [5, 6, 7] }
  expect(auditLog.received("record")).toEqual([
    { action: "profile.materials_changed", actorId: 50, at: NOW, subjectType: "User", subjectId: 50, metadata, ip: "1.2.3.4" },
  ])
  expect(transaction.calls).toBe(1)
})

test("EPM-05 : aucune matière, ou quatre, est refusé avant toute lecture, rien n'est écrit", async () => {
  const [none, four] = [await update([]), await update(MATERIALS.map((material) => material.slug))]
  expect(refusal(none.result)).toEqual(["invalid", { material_slugs: ["blank"] }])
  expect(refusal(four.result)).toEqual(["invalid", { material_slugs: ["too_many"] }])
  for (const { taxonomy, expectNothingWritten } of [none, four]) {
    expect(taxonomy.called).toEqual([])
    expectNothingWritten()
  }
})

test("une matière supprimée entre-temps, ou inventée, est refusée comme inconnue", async () => {
  const { result, expectNothingWritten } = await update(["svt", "latin"])
  expect(refusal(result)).toEqual(["invalid", { material_slugs: ["inclusion"] }])
  expectNothingWritten()
})

test.each([
  ["la même liste", ["physique-chimie", "svt"]],
  ["les mêmes matières dans un autre ordre", ["svt", "physique-chimie"]],
])("%s réussit sans rien écrire ni auditer", async (_title, slugs) => {
  const { result, expectNothingWritten } = await update(slugs)
  expect(codeOf(result)).toBe("ok")
  expectNothingWritten()
})

test("l'audit garde l'ordre vraiment stocké : les matières gardées d'abord, les nouvelles ensuite", async () => {
  const { result, teacherMaterials, auditLog } = await update(["mathematiques", "svt", "physique-chimie"])
  granted(result)
  expect(teacherMaterials.received("replace")).toMatchObject([{ materialIds: [7, 6, 5] }])
  expect(auditLog.received("record")).toMatchObject([{ metadata: { school_id: 31, from: [5, 6], to: [5, 6, 7] } }])
  expect(await teacherMaterials.materialIdsFor({ teacherId: 50, schoolId: 31 })).toEqual([5, 6, 7])
})

test("un enseignant détaché de l'établissement entre-temps est refusé, rien n'est audité", async () => {
  const { result, auditLog } = await update(["svt", "mathematiques"], { detached: ["50/31"] })
  expect(codeOf(result)).toBe("forbidden")
  expect(auditLog.called).toEqual([])
})

test.each([
  ["un élève", actor("student", 2)],
  ["une direction", actor("school_admin", 3, { schoolId: 31 })],
  ["l'équipe", actor("team", 4, { teamRole: "admin" })],
  ["un enseignant sans établissement", actor("teacher", 50)],
])("EPM-08 à EPM-10 : %s est refusé, avant toute lecture", async (_who, by) => {
  const { result, taxonomy, expectNothingWritten } = await update(["svt"], { by })
  expect(codeOf(result)).toBe("forbidden")
  expect(taxonomy.called).toEqual([])
  expectNothingWritten()
})

test("le formulaire ne garde que des slugs bien formés, sans doublon, quatre au plus", () => {
  const dto = new TeacherMaterialsInput({ materialSlugs: ["svt", "", "svt", { a: "b" }, "SVT!", "pc", "a", "b", "c"] })
  expect(dto.materialSlugs).toEqual(["svt", "pc", "a", "b"])
  expect(new TeacherMaterialsInput({ materialSlugs: null }).materialSlugs).toEqual([])
})
