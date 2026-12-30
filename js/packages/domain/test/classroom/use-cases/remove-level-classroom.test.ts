import { beforeEach, expect, it } from "vitest"
import type { Classroom, ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { RemoveLevelClassroom } from "../../../src/classroom/use-cases/remove-level-classroom.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { ManageSchoolStructurePolicy } from "../../../src/school/policies/manage-school-structure-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, classroom, codeOf, FakeAuditLog, FakeTransaction, refused, school, schoolsOf, stub, unwrap } from "../fakes.ts"

const NOW = new Date("2026-09-28T10:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "field" })
const direction = (schoolId: number | null) => actor({ userId: 11, role: "school_admin", schoolId, staffPosition: "head" })
const SCHOOLS = schoolsOf(
  school({ id: 5, publicId: "lycee" }),
  school({ id: 8, publicId: "brouillon", status: "draft" }),
  school({ id: 9, publicId: "autre" }),
  school({ id: 6, publicId: "ferme", status: "inactive" }),
)
const row = (id: number, name: string, fields: ClassroomFields = {}) =>
  classroom({ id, publicId: `cls-${id}`, name, schoolId: 5, levelId: 1, ...fields })

let rows: Classroom[]
let deleted: number[]
let auditLog: FakeAuditLog
let transaction: FakeTransaction
beforeEach(() => {
  rows = [
    row(1, "6ème 1"),
    row(2, "6ème 2"),
    row(3, "6ème 10"),
    row(4, "Tle D 1", { levelId: 7, seriesId: 105 }),
    row(5, "Tle D 2", { levelId: 7, seriesId: 105 }),
    row(6, "6ème 1", { schoolYear: "2025-2026" }),
    row(7, "6ème 1", { schoolId: 9 }),
  ]
  deleted = []
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
})

/** La classe 5 a eu des élèves. */
const CLASSROOMS = stub<ClassroomRepositoryPort>({
  findByPublicId: async ({ publicId }) => rows.find((candidate) => candidate.publicId === publicId) ?? null,
  namesInLevel: async (level) =>
    rows
      .filter(
        ({ schoolId, schoolYear, levelId, seriesId, isActive }) =>
          isActive &&
          schoolId === level.schoolId &&
          schoolYear === level.schoolYear &&
          levelId === level.levelId &&
          seriesId === level.seriesId,
      )
      .map(({ name }) => name),
  async deleteIfUnused({ id }) {
    if (id === 5) return failure("conflict", { base: ["has_students"] })
    deleted.push(id)
    rows = rows.filter((candidate) => candidate.id !== id)
    return success()
  },
})
const remove = (classroomPublicId: string, options: { actor?: Actor | null; schoolPublicId?: string } = {}) =>
  new RemoveLevelClassroom({
    classrooms: CLASSROOMS,
    schools: SCHOOLS,
    auditLog,
    policy: new ManageSchoolStructurePolicy(),
    transaction,
    clock: fixedClock(NOW),
  }).call({ actor: TEAM, schoolPublicId: "lycee", classroomPublicId, ...options })
const trace = (actorId: number) => ({
  action: "school.changed",
  actorId,
  at: NOW,
  subjectType: "School",
  subjectId: 5,
  metadata: { change: "classroom_removed", classroom_public_id: "cls-3", name: "6ème 10" },
})
function expectNothingDeleted() {
  expect(deleted).toEqual([])
  expect(auditLog.events).toEqual([])
}

it("la dernière classe du niveau, jamais utilisée, est supprimée et le retrait est tracé", async () => {
  expect(unwrap(await remove("cls-3")).name).toBe("6ème 10")
  expect(deleted).toEqual([3])
  expect(auditLog.events).toEqual([trace(7)])
  expect(transaction.calls).toBe(1)
})

it("ADR-0088 : une classe archivée n'est jamais la dernière, « − » retire la dernière classe active", async () => {
  rows.push(row(8, "6ème 11", { status: "archived" }))
  expect(await remove("cls-8")).toEqual(refused("conflict", { base: ["not_last"] }))
  unwrap(await remove("cls-3"))
})

it("une classe qui a servi est refusée avec sa raison : rien n'est supprimé ni tracé", async () => {
  expect(await remove("cls-5")).toEqual(refused("conflict", { base: ["has_students"] }))
  expectNothingDeleted()
})

it("une classe qui n'est plus la dernière de son niveau est refusée", async () => {
  expect(await remove("cls-2")).toEqual(refused("conflict", { base: ["not_last"] }))
  expect(deleted).toEqual([])
})

it("tout statut d'établissement : un brouillon peut être ajusté", async () => {
  rows.push(row(8, "6ème 1", { schoolId: 8 }))
  unwrap(await remove("cls-8", { schoolPublicId: "brouillon" }))
})

it("une classe inconnue, d'un autre établissement ou d'une autre année donne not_found", async () => {
  for (const publicId of ["inconnue", "cls-7", "cls-6"]) expect(codeOf(await remove(publicId))).toBe("not_found")
  expect(codeOf(await remove("cls-3", { schoolPublicId: "inconnu" }))).toBe("not_found")
  expect(deleted).toEqual([])
})

it("ni enseignant, ni visiteur, ni direction sans établissement : forbidden, rien n'est supprimé", async () => {
  for (const other of [actor({ userId: 3, role: "teacher", schoolId: 5 }), direction(null), null]) {
    expect(codeOf(await remove("cls-3", { actor: other }))).toBe("forbidden")
  }
  expectNothingDeleted()
})

it("un établissement inconnu reste not_found, quel que soit l'acteur", async () => {
  expect(codeOf(await remove("cls-3", { actor: null, schoolPublicId: "inconnu" }))).toBe("not_found")
  expect(codeOf(await remove("cls-3", { actor: direction(5), schoolPublicId: "inconnu" }))).toBe("not_found")
})

it("GD-09 : la direction retire la dernière classe jamais utilisée de son établissement, tracée à son nom", async () => {
  unwrap(await remove("cls-3", { actor: direction(5) }))
  expect(deleted).toEqual([3])
  expect(auditLog.events).toEqual([trace(11)])
})

it("GD-10 : pour la direction aussi, une classe qui a servi est refusée avec sa raison", async () => {
  expect(await remove("cls-5", { actor: direction(5) })).toEqual(refused("conflict", { base: ["has_students"] }))
  expectNothingDeleted()
})

it("GD-11 : la direction de A sur l'établissement B : forbidden, les classes de B n'ont pas changé", async () => {
  expect(codeOf(await remove("cls-7", { actor: direction(5), schoolPublicId: "autre" }))).toBe("forbidden")
  expect(rows).toHaveLength(7)
  expectNothingDeleted()
})

it("une classe de B passée sur l'établissement A de la direction : not_found", async () => {
  expect(codeOf(await remove("cls-7", { actor: direction(5) }))).toBe("not_found")
  expect(deleted).toEqual([])
})

it("GD-12 : la direction d'un établissement inactif : forbidden ; l'équipe, elle, y retire encore (ADR-0059)", async () => {
  rows.push(row(9, "6ème 1", { schoolId: 6 }))
  expect(codeOf(await remove("cls-9", { actor: direction(6), schoolPublicId: "ferme" }))).toBe("forbidden")
  expect(deleted).toEqual([])
  unwrap(await remove("cls-9", { schoolPublicId: "ferme" }))
})
