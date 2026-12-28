import { beforeEach, expect, it } from "vitest"
import { Level } from "../../../src/catalog/entities/level.ts"
import { TaxonomyLookup } from "../../../src/catalog/entities/taxonomy-lookup.ts"
import { Classroom } from "../../../src/classroom/entities/classroom.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { AddLevelClassroom } from "../../../src/classroom/use-cases/add-level-classroom.ts"
import { ManageSchoolStructurePolicy } from "../../../src/school/policies/manage-school-structure-policy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import {
  actor,
  codeOf,
  FakeAuditLog,
  FakeTransaction,
  referential,
  refused,
  school,
  schoolsOf,
  stub,
  taxonomyOf,
  unwrap,
  YEAR,
} from "../fakes.ts"

const NOW = new Date("2026-09-28T10:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "field" })
const direction = (schoolId: number | null) => actor({ userId: 11, role: "school_admin", schoolId, staffPosition: "head" })
const SCHOOLS = schoolsOf(
  school({ id: 5, publicId: "lycee" }),
  school({ id: 6, publicId: "ferme", status: "inactive" }),
  school({ id: 8, publicId: "brouillon", status: "draft" }),
  school({ id: 9, publicId: "college", cycle: "first" }),
  school({ id: 12, publicId: "autre" }),
)

let created: Classroom[]
let auditLog: FakeAuditLog
let transaction: FakeTransaction
let lookup: TaxonomyLookup
let classrooms: ClassroomRepositoryPort

/** Comme l'index unique : un nom par école et par année. steal : noms pris par un autre juste avant l'écriture. */
function repository(names: readonly string[], steal: string[] = []): ClassroomRepositoryPort {
  const taken = new Set(names)
  return stub<ClassroomRepositoryPort>({
    async namesIn(input) {
      expect(input).toEqual({ schoolId: 5, schoolYear: YEAR })
      return new Set(taken)
    },
    async create({ classroom: written }) {
      const stolen = steal.shift()
      if (stolen !== undefined) taken.add(stolen)
      if (taken.has(written.name)) return failure("conflict", { name: ["taken"] })
      taken.add(written.name)
      const { schoolId, levelId, schoolYear } = written
      const saved = new Classroom({ ...written, schoolId, levelId, schoolYear, id: 40 + created.length, publicId: `cls${created.length}` })
      created.push(saved)
      return success(saved)
    },
  })
}

beforeEach(() => {
  created = []
  auditLog = new FakeAuditLog()
  transaction = new FakeTransaction()
  lookup = referential().lookup
  classrooms = repository(["6ème 1", "6ème 2", "6ème 3", "6ème 4", "Tle D 1", "Tle D 3"])
})

const add = (input: Partial<Parameters<AddLevelClassroom["call"]>[0]> = {}) =>
  new AddLevelClassroom({
    classrooms,
    schools: SCHOOLS,
    taxonomy: taxonomyOf(lookup),
    auditLog,
    policy: new ManageSchoolStructurePolicy(),
    transaction,
    clock: fixedClock(NOW),
  }).call({ actor: TEAM, schoolPublicId: "lycee", levelSlug: "6eme", seriesSlug: null, ...input })

function expectNothingWritten() {
  expect(created).toEqual([])
  expect(auditLog.events).toEqual([])
}

it("« + » sur la 6ème crée la « 6ème 5 », active, de l'année, au plafond par défaut, et la trace", async () => {
  const written = unwrap(await add())
  expect(created).toEqual([written])
  expect(written).toMatchObject({
    schoolId: 5,
    levelId: 1,
    seriesId: null,
    schoolYear: YEAR,
    name: "6ème 5",
    maxStudents: 80,
    status: "active",
  })
  expect(auditLog.events).toEqual([
    {
      action: "school.changed",
      actorId: 7,
      at: NOW,
      subjectType: "School",
      subjectId: 5,
      metadata: { change: "classroom_added", classroom_public_id: "cls0", name: "6ème 5" },
    },
  ])
  expect(transaction.calls).toBe(1)
})

it("la numérotation suit le plus grand numéro de la série : « Tle D 4 » après « Tle D 1 » et « Tle D 3 »", async () => {
  expect(unwrap(await add({ levelSlug: "tle", seriesSlug: "d" }))).toMatchObject({ name: "Tle D 4", levelId: 7, seriesId: 5 })
  expect(unwrap(await add({ levelSlug: "tle", seriesSlug: "a1" })).name).toBe("Tle A1 1")
})

it("le nom suivant pris entre-temps est recalculé une fois", async () => {
  classrooms = repository(["6ème 1"], ["6ème 2"])
  expect(unwrap(await add()).name).toBe("6ème 3")
  expect(auditLog.events).toHaveLength(1)
})

it("pris deux fois de suite : conflict name_taken, rien n'est tracé", async () => {
  classrooms = repository(["6ème 1"], ["6ème 2", "6ème 3"])
  expect(await add()).toEqual(refused("conflict", { base: ["name_taken"] }))
  expect(auditLog.events).toEqual([])
})

it("mêmes règles qu'« Ajouter une classe » : ni désactivé, ni brouillon, premier cycle au collège, couple ouvert", async () => {
  expect(await add({ schoolPublicId: "ferme" })).toEqual(refused("conflict", { base: ["school_inactive"] }))
  expect(await add({ schoolPublicId: "brouillon" })).toEqual(refused("conflict", { base: ["school_draft"] }))
  expect(await add({ schoolPublicId: "college", levelSlug: "2nde", seriesSlug: "a" })).toEqual(
    refused("invalid", { level_slug: ["not_allowed"] }),
  )
  expect(await add({ seriesSlug: "d" })).toEqual(refused("invalid", { series_slug: ["not_allowed"] }))
  expect(await add({ levelSlug: "tle" })).toEqual(refused("invalid", { series_slug: ["blank"] }))
  expect(codeOf(await add({ levelSlug: "cp" }))).toBe("invalid")
  expectNothingWritten()
})

it("un nom trop long pour la classe (niveau au nom long) est refusé sans écriture", async () => {
  const level = new Level({ id: 1, slug: "6eme", name: "Sixième du cycle un", position: 1, cycle: "first" })
  lookup = new TaxonomyLookup({ levels: [level], series: [], materials: [], pairs: [] })
  expect(await add()).toEqual(refused("invalid", { name: [{ code: "too_long", count: 15 }] }))
  expect(created).toEqual([])
})

it("un établissement inconnu donne not_found", async () => {
  expect(codeOf(await add({ schoolPublicId: "inconnu" }))).toBe("not_found")
})

it("un établissement inconnu reste not_found, quel que soit l'acteur", async () => {
  expect(codeOf(await add({ actor: null, schoolPublicId: "inconnu" }))).toBe("not_found")
  expect(codeOf(await add({ actor: direction(5), schoolPublicId: "inconnu" }))).toBe("not_found")
})

it("ni élève, ni enseignant, ni visiteur, ni direction sans établissement : forbidden, rien n'est écrit", async () => {
  const actors = [actor({ userId: 3, role: "teacher", schoolId: 5 }), actor({ userId: 4, role: "student" }), direction(null), null]
  for (const other of actors) expect(codeOf(await add({ actor: other }))).toBe("forbidden")
  expectNothingWritten()
})

it("GD-08 : la direction de son établissement actif ajoute la « 6ème 5 », tracée à son nom", async () => {
  expect(unwrap(await add({ actor: direction(5) })).name).toBe("6ème 5")
  expect(created.map(({ schoolId }) => schoolId)).toEqual([5])
  expect(auditLog.events).toEqual([
    expect.objectContaining({
      action: "school.changed",
      actorId: 11,
      subjectId: 5,
      metadata: { change: "classroom_added", classroom_public_id: "cls0", name: "6ème 5" },
    }),
  ])
})

it("GD-11 : la direction de A sur l'établissement B : forbidden, rien n'est écrit ni tracé", async () => {
  expect(codeOf(await add({ actor: direction(5), schoolPublicId: "autre" }))).toBe("forbidden")
  expectNothingWritten()
})

it("GD-12 : la direction d'un établissement inactif ou en brouillon : forbidden (et non le conflit de l'équipe)", async () => {
  expect(codeOf(await add({ actor: direction(6), schoolPublicId: "ferme" }))).toBe("forbidden")
  expect(codeOf(await add({ actor: direction(8), schoolPublicId: "brouillon" }))).toBe("forbidden")
  expect(codeOf(await add({ schoolPublicId: "ferme" }))).toBe("conflict")
  expectNothingWritten()
})
