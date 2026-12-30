import { beforeEach, expect, it } from "vitest"
import type { Classroom, ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { ArchiveClassroom } from "../../../src/classroom/use-cases/archive-classroom.ts"
import { ArchiveLevelClassrooms } from "../../../src/classroom/use-cases/archive-level-classrooms.ts"
import { RestoreClassroom } from "../../../src/classroom/use-cases/restore-classroom.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { ManageSchoolStructurePolicy } from "../../../src/school/policies/manage-school-structure-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, type Result, success } from "../../../src/shared/result.ts"
import { actor, classroom, codeOf, FakeAuditLog, FakeTransaction, refused, school, schoolsOf, stub, unwrap, YEAR } from "../fakes.ts"

const NOW = new Date("2026-10-10T10:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "field" })
const direction = (schoolId: number | null) => actor({ userId: 4, role: "school_admin", schoolId, staffPosition: "head" })
const SCHOOLS = schoolsOf(
  school({ id: 5, publicId: "lycee" }),
  school({ id: 9, publicId: "autre" }),
  school({ id: 6, publicId: "ferme", status: "inactive" }),
)

let rows: ClassroomFields[]
let auditLog: FakeAuditLog
let transaction: FakeTransaction

beforeEach(() => {
  const row = (id: number, name: string, fields: ClassroomFields = {}) => ({
    id,
    publicId: `cls-${id}`,
    schoolId: 5,
    levelId: 1,
    schoolYear: YEAR,
    name,
    status: "active",
    ...fields,
  })
  rows = [
    row(1, "6ème 1"),
    row(2, "6ème 2"),
    row(3, "6ème 3", { status: "archived", archivedAt: new Date("2026-10-09T10:00:00Z") }),
    row(4, "5ème 1", { levelId: 2 }),
    row(5, "6ème 1", { schoolId: 9 }),
    row(6, "6ème 1", { schoolYear: "2025-2026" }),
  ]
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
})

/** Un seul faux de repository pour les trois cas d'usage. */
function change(id: number, status: string, archivedAt: Date | null, reason: string): Result<Classroom> {
  const index = rows.findIndex((row) => row.id === id)
  if (rows[index]?.status === status) return failure("conflict", { base: [reason] })
  rows[index] = { ...rows[index], status, archivedAt }
  return success(classroom(rows[index]))
}
const CLASSROOMS = stub<ClassroomRepositoryPort>({
  async findByPublicId({ publicId }) {
    const row = rows.find((candidate) => candidate.publicId === publicId)
    return row ? classroom(row) : null
  },
  archive: async ({ id, at }) => change(id, "archived", at, "already_archived"),
  restore: async ({ id }) => change(id, "active", null, "not_archived"),
  async archiveLevel({ schoolId, schoolYear, levelId, at }) {
    const targets = rows
      .map((row) => classroom(row))
      .filter((row) => row.schoolId === schoolId && row.schoolYear === schoolYear && row.levelId === levelId && row.isActive)
    for (const { id } of targets) change(id, "archived", at, "already_archived")
    return targets.length
  },
})

type Options = { actor?: Actor | null; schoolPublicId?: string }
const deps = () => ({
  classrooms: CLASSROOMS,
  schools: SCHOOLS,
  auditLog,
  policy: new ManageSchoolStructurePolicy(),
  transaction,
  clock: fixedClock(NOW),
})
const archive = (classroomPublicId: string, options: Options = {}) =>
  new ArchiveClassroom(deps()).call({ actor: TEAM, schoolPublicId: "lycee", classroomPublicId, ...options })
const restore = (classroomPublicId: string, options: Options = {}) =>
  new RestoreClassroom(deps()).call({ actor: TEAM, schoolPublicId: "lycee", classroomPublicId, ...options })
const archiveLevel = (levelId: number, options: Options = {}) =>
  new ArchiveLevelClassrooms(deps()).call({ actor: TEAM, schoolPublicId: "lycee", levelId, ...options })
const trace = (metadata: Record<string, unknown>) => ({
  action: "school.changed",
  actorId: 7,
  at: NOW,
  subjectType: "School",
  subjectId: 5,
  metadata,
})

it("l'équipe archive une classe, avec la date d'archivage, et l'archivage est tracé", async () => {
  expect(unwrap(await archive("cls-1"))).toMatchObject({ status: "archived", archivedAt: NOW })
  expect(auditLog.events).toEqual([trace({ change: "classroom_archived", classroom_public_id: "cls-1", name: "6ème 1" })])
  expect(transaction.calls).toBe(1)
})

it("la direction archive dans son établissement actif, pas ailleurs ni dans un établissement inactif", async () => {
  expect(codeOf(await archive("cls-1", { actor: direction(5) }))).toBe("ok")
  expect(codeOf(await archive("cls-5", { actor: direction(5), schoolPublicId: "autre" }))).toBe("forbidden")
  expect(codeOf(await archive("cls-2", { actor: direction(6), schoolPublicId: "ferme" }))).toBe("forbidden")
  expect(auditLog.events).toHaveLength(1)
})

it("archiver une classe déjà archivée est un conflit, sans trace", async () => {
  expect(await archive("cls-3")).toEqual(refused("conflict", { base: ["already_archived"] }))
  expect(auditLog.events).toEqual([])
})

it("classe inconnue, d'un autre établissement ou d'une autre année : not_found", async () => {
  for (const publicId of ["inconnue", "cls-5", "cls-6"]) expect(codeOf(await archive(publicId))).toBe("not_found")
  expect(codeOf(await archive("cls-1", { schoolPublicId: "inconnu" }))).toBe("not_found")
  expect(auditLog.events).toEqual([])
})

it("ni enseignant, ni visiteur, ni direction sans établissement : forbidden", async () => {
  for (const other of [actor({ userId: 3, role: "teacher", schoolId: 5 }), direction(null), null]) {
    expect(codeOf(await archive("cls-1", { actor: other }))).toBe("forbidden")
  }
  expect(auditLog.events).toEqual([])
})

it("restaurer remet la classe active, sans date, et la trace", async () => {
  expect(unwrap(await restore("cls-3"))).toMatchObject({ status: "active", archivedAt: null })
  expect(auditLog.events).toEqual([trace({ change: "classroom_restored", classroom_public_id: "cls-3", name: "6ème 3" })])
})

it("restaurer une classe active est un conflit ; les droits et l'année valent comme pour l'archivage", async () => {
  expect(await restore("cls-1")).toEqual(refused("conflict", { base: ["not_archived"] }))
  expect(codeOf(await restore("cls-3", { actor: direction(9) }))).toBe("forbidden")
  for (const publicId of ["cls-6", "inconnue", "cls-5"]) expect(codeOf(await restore(publicId))).toBe("not_found")
  expect(codeOf(await restore("cls-3", { schoolPublicId: "inconnu" }))).toBe("not_found")
  expect(auditLog.events).toEqual([])
})

it("archiver un niveau archive ses classes actives de l'année, une seule trace chiffrée", async () => {
  expect(await archiveLevel(1)).toEqual(success(2))
  expect(rows.map(({ status }) => status)).toEqual(["archived", "archived", "archived", "active", "active", "active"])
  expect(auditLog.events).toEqual([trace({ change: "level_archived", level_id: 1, classrooms_count: 2 })])
})

it("un niveau sans classe active est un conflit ; droits comme pour une classe", async () => {
  await archiveLevel(1)
  auditLog.events.length = 0
  expect(await archiveLevel(1)).toEqual(refused("conflict", { base: ["nothing_to_archive"] }))
  expect(codeOf(await archiveLevel(2, { actor: direction(9) }))).toBe("forbidden")
  expect(codeOf(await archiveLevel(2, { schoolPublicId: "inconnu" }))).toBe("not_found")
  expect(auditLog.events).toEqual([])
})
