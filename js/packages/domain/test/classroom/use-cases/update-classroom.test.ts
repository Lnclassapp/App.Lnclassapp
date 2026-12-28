import { beforeEach, expect, it } from "vitest"
import { ClassroomSettingsInput } from "../../../src/classroom/dtos/classroom-settings-input.ts"
import type { Classroom, ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { UpdateClassroom } from "../../../src/classroom/use-cases/update-classroom.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { AuditLogPort } from "../../../src/identity/ports/audit-log-port.ts"
import { ManageSchoolStructurePolicy } from "../../../src/school/policies/manage-school-structure-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { type Failure, success } from "../../../src/shared/result.ts"
import type { TransactionPort } from "../../../src/shared/transaction-port.ts"
import { actor, classroom, codeOf, referential, refused, school, schoolsOf, stub, taxonomyOf, unwrap } from "../fakes.ts"

const NOW = new Date("2026-10-16T10:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "field" })
const direction = (schoolId: number) => actor({ userId: 4, role: "school_admin", schoolId, staffPosition: "head" })
const SCHOOLS = schoolsOf(
  school({ id: 5, publicId: "lycee" }),
  school({ id: 9, publicId: "autre" }),
  school({ id: 6, publicId: "ferme", status: "inactive" }),
)
const row = (id: number, name: string, fields: ClassroomFields = {}) =>
  classroom({ id, publicId: `cls-${id}`, name, schoolId: 5, levelId: 1, maxStudents: 80, ...fields })
const ROWS = [
  row(1, "6ème 3"),
  row(2, "Tle D 2", { levelId: 7, seriesId: 5 }),
  row(3, "6ème 4", { status: "archived" }),
  row(4, "6ème 1", { schoolId: 9 }),
  row(5, "6ème 1", { schoolYear: "2025-2026" }),
  row(6, "Bilingue"),
  row(7, "6ème A"),
]

let journal: string[]
let writes: unknown[]
let traces: Parameters<AuditLogPort["record"]>[0][]
let refusal: Failure | null
/** L'état lu sous le verrou, quand une autre écriture a passé depuis la lecture. */
let lockedState: Classroom | null
beforeEach(() => {
  journal = []
  writes = []
  traces = []
  refusal = null
  lockedState = null
})

type Options = { suffix?: string; maxStudents?: string; actor?: Actor | null; schoolPublicId?: string }
const update = (classroomPublicId: string, options: Options = {}) => {
  const { suffix = "A", maxStudents = "95", actor: by = TEAM, schoolPublicId = "lycee" } = options
  return new UpdateClassroom({
    classrooms: stub<ClassroomRepositoryPort>({
      findByPublicId: async ({ publicId }) => ROWS.find((candidate) => candidate.publicId === publicId) ?? null,
      async updateSettings(input) {
        journal.push("write")
        writes.push(input)
        const read = ROWS.find(({ id }) => id === input.id)
        if (refusal || !read) return refusal ?? refused("not_found")
        return success({ before: lockedState ?? read, after: row(input.id, input.name, { maxStudents: input.maxStudents }) })
      },
    }),
    schools: SCHOOLS,
    taxonomy: taxonomyOf(referential().lookup),
    auditLog: stub<AuditLogPort>({
      async record(entry) {
        journal.push("audit")
        traces.push(entry)
        return true
      },
    }),
    policy: new ManageSchoolStructurePolicy(),
    transaction: stub<TransactionPort>({
      async call(block) {
        journal.push("begin")
        const value = await block()
        journal.push("commit")
        return value
      },
    }),
    clock: fixedClock(NOW),
  }).call({ actor: by, schoolPublicId, classroomPublicId, dto: new ClassroomSettingsInput({ suffix, maxStudents }) })
}
const metadata = () => traces.map((trace) => trace.metadata)

it("l'équipe renomme « 6ème 3 » en « 6ème A » et relève son plafond : écrit sous transaction et tracé", async () => {
  expect(unwrap(await update("cls-1"))).toMatchObject({ name: "6ème A", maxStudents: 95 })
  expect(writes).toEqual([{ id: 1, name: "6ème A", maxStudents: 95 }])
  expect(traces).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "School",
      subjectId: 5,
      metadata: {
        change: "classroom_updated",
        classroom_public_id: "cls-1",
        name: "6ème A",
        previous_name: "6ème 3",
        max_students: 95,
        previous_max_students: 80,
      },
    },
  ])
  expect(journal).toEqual(["begin", "write", "audit", "commit"])
})

it("le nom seul, ou le plafond seul, change : une écriture, une trace", async () => {
  unwrap(await update("cls-2", { suffix: "3", maxStudents: "80" }))
  unwrap(await update("cls-7"))
  expect(writes).toEqual([
    { id: 2, name: "Tle D 3", maxStudents: 80 },
    { id: 7, name: "6ème A", maxStudents: 95 },
  ])
  expect(metadata()).toMatchObject([
    { name: "Tle D 3", previous_name: "Tle D 2", max_students: 80, previous_max_students: 80 },
    { name: "6ème A", previous_name: "6ème A", max_students: 95, previous_max_students: 80 },
  ])
})

it("la trace garde l'état lu sous le verrou, pas celui lu avant lui", async () => {
  lockedState = row(1, "6ème B", { maxStudents: 70 })
  await update("cls-1")
  expect(metadata()).toMatchObject([{ previous_name: "6ème B", previous_max_students: 70 }])
})

it("enregistrer sans rien changer réussit : ni transaction, ni écriture, ni trace", async () => {
  expect(unwrap(await update("cls-1", { suffix: " 3 ", maxStudents: "80" })).name).toBe("6ème 3")
  expect(journal).toEqual([])
})

it("le préfixe vient du niveau et de la série de la classe : une Tle D reste une Tle D", async () => {
  const changed = unwrap(await update("cls-2", { suffix: "  C   3 ", maxStudents: "60", actor: direction(5) }))
  expect(changed).toMatchObject({ name: "Tle D C 3", maxStudents: 60 })
})

it("un nom libre d'avant l'ADR-0098 est ramené au préfixe du barème", async () => {
  expect(unwrap(await update("cls-6")).name).toBe("6ème A")
})

it("la direction modifie dans son établissement actif ; ni ailleurs, ni dans un établissement inactif", async () => {
  unwrap(await update("cls-1", { actor: direction(5) }))
  expect(codeOf(await update("cls-4", { actor: direction(5), schoolPublicId: "autre" }))).toBe("forbidden")
  expect(codeOf(await update("cls-1", { actor: direction(6), schoolPublicId: "ferme" }))).toBe("forbidden")
  expect(writes).toHaveLength(1)
})

it("l'enseignant, l'élève et la direction de rang « vie scolaire » ne modifient aucune classe", async () => {
  const educator = actor({ userId: 10, role: "school_admin", schoolId: 5, staffPosition: "educator" })
  for (const other of [actor({ userId: 8, role: "teacher" }), actor({ userId: 9, role: "student" }), educator]) {
    expect(codeOf(await update("cls-1", { actor: other }))).toBe("forbidden")
  }
  expect(writes).toEqual([])
})

it("établissement inconnu, classe d'un autre établissement, d'une année passée ou inconnue : introuvable", async () => {
  expect(codeOf(await update("cls-1", { schoolPublicId: "inconnu" }))).toBe("not_found")
  expect(codeOf(await update("cls-4", { actor: direction(5) }))).toBe("not_found")
  for (const publicId of ["cls-4", "cls-5", "cls-404"]) expect(codeOf(await update(publicId))).toBe("not_found")
  expect(writes).toEqual([])
})

it("une classe archivée ne se modifie pas : on la restaure d'abord", async () => {
  expect(await update("cls-3")).toEqual(refused("conflict", { base: ["archived"] }))
  expect(writes).toEqual([])
})

it("suffixe vide, plafond hors de 1 à 150 : invalide, sans écriture", async () => {
  expect(await update("cls-1", { suffix: "  " })).toEqual(refused("invalid", { suffix: ["blank"] }))
  for (const maxStudents of ["151", "0"]) {
    const result = await update("cls-1", { maxStudents })
    expect(codeOf(result)).toBe("invalid")
    expect(result.ok ? [] : Object.keys(result.errors)).toEqual(["max_students"])
  }
  expect(writes).toEqual([])
})

it("le nom complet tient en 15 caractères : la place du suffixe dépend du préfixe", async () => {
  unwrap(await update("cls-2", { suffix: "Excellenc" })) // « Tle D Excellenc », 15
  expect(await update("cls-2", { suffix: "Excellence" })).toEqual(refused("invalid", { suffix: ["too_long"] }))
  expect(writes).toHaveLength(1)
})

it.each([{ max_students: [{ code: "below_headcount", count: 42 }] }, { suffix: ["taken"] }])(
  "un refus du repository (plafond sous l'effectif, nom pris) ressort tel quel, sans trace (%#)",
  async (errors) => {
    refusal = refused("conflict", errors)
    expect(await update("cls-1")).toBe(refusal)
    expect(journal).toEqual(["begin", "write", "commit"])
  },
)
