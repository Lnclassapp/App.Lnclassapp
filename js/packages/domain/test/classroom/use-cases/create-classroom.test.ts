import { beforeEach, expect, it } from "vitest"
import { ClassroomInput, type ClassroomInputFields } from "../../../src/classroom/dtos/classroom-input.ts"
import { Classroom } from "../../../src/classroom/entities/classroom.ts"
import { ManageClassroomPolicy } from "../../../src/classroom/policies/manage-classroom-policy.ts"
import type { ClassroomRepositoryPort } from "../../../src/classroom/ports/classroom-repository-port.ts"
import { CreateClassroom } from "../../../src/classroom/use-cases/create-classroom.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { actor, codeOf, FakeEventLog, referential, refused, school, schoolsOf, stub, taxonomyOf, unwrap } from "../fakes.ts"

const NOW = new Date("2026-09-25T10:00:00Z")
const TEAM = actor({ userId: 7, role: "team", teamRole: "field" })
const TEACHER = actor({ userId: 3, role: "teacher", schoolId: 5 })
const SCHOOLS = schoolsOf(
  school({ id: 5, publicId: "lycee" }),
  school({ id: 6, publicId: "ferme", status: "inactive" }),
  school({ id: 7, publicId: "brouillon", status: "draft" }),
  school({ id: 8, publicId: "college", cycle: "first" }),
)

let created: Classroom[]
let eventLog: FakeEventLog
beforeEach(() => {
  created = []
  eventLog = new FakeEventLog()
})

const CLASSROOMS = stub<ClassroomRepositoryPort>({
  async create({ classroom: { schoolId, levelId, schoolYear, ...fields } }) {
    if (schoolId === 5 && schoolYear === "2026-2027" && fields.name === "Tle D 1") return failure("conflict", { name: ["taken"] })
    const saved = new Classroom({ ...fields, schoolId, levelId, schoolYear, id: 31, publicId: "abcdefghijkmno" })
    created.push(saved)
    return success(saved)
  },
})
const create = ({ actor: by = TEAM, now = NOW, ...fields }: ClassroomInputFields & { actor?: Actor | null; now?: Date } = {}) =>
  new CreateClassroom({
    classrooms: CLASSROOMS,
    schools: SCHOOLS,
    taxonomy: taxonomyOf(referential().lookup),
    policy: new ManageClassroomPolicy(),
    clock: fixedClock(now),
    eventLog,
  }).call({
    actor: by,
    dto: new ClassroomInput({ schoolPublicId: "lycee", levelSlug: "tle", seriesSlug: "d", name: "Tle D 7", maxStudents: 60, ...fields }),
  })

it("l'équipe crée une classe active pour l'année scolaire en cours, avec le code tiré par le repository", async () => {
  const written = unwrap(await create())
  expect(created).toEqual([written])
  expect(written).toMatchObject({
    schoolId: 5,
    levelId: 7,
    seriesId: 5,
    schoolYear: "2026-2027",
    name: "Tle D 7",
    maxStudents: 60,
    status: "active",
  })
})

it("l'année scolaire suit la date : le 15 août 2027 est encore en 2026-2027", async () => {
  expect(unwrap(await create({ now: new Date("2027-08-15T00:00:00Z") })).schoolYear).toBe("2026-2027")
  expect(unwrap(await create({ now: new Date("2027-09-01T00:00:00Z"), name: "Tle D 8" })).schoolYear).toBe("2027-2028")
})

it("un niveau sans série, sans série donnée", async () => {
  const written = unwrap(await create({ levelSlug: "6eme", seriesSlug: null, name: "6ème 5" }))
  expect(written).toMatchObject({ schoolId: 5, levelId: 1, seriesId: null })
})

it("un établissement en brouillon ou désactivé ne reçoit pas de classe : conflict", async () => {
  expect(await create({ schoolPublicId: "brouillon" })).toEqual(refused("conflict", { base: ["school_draft"] }))
  expect(await create({ schoolPublicId: "ferme" })).toEqual(refused("conflict", { base: ["school_inactive"] }))
  expect(created).toEqual([])
})

it("hors de l'équipe : forbidden, rien n'est écrit, avant même de lire la saisie", async () => {
  expect(codeOf(await create({ actor: TEACHER }))).toBe("forbidden")
  expect(codeOf(await create({ actor: null, name: "" }))).toBe("forbidden")
  expect(created).toEqual([])
})

it("une saisie invalide donne invalid, avec les erreurs du formulaire", async () => {
  const result = await create({ name: "", maxStudents: 200 })
  expect(result).toMatchObject({ ok: false, code: "invalid" })
  expect(result.ok ? [] : Object.keys(result.errors)).toEqual(["name", "max_students"])
  expect(created).toEqual([])
})

it("un établissement inconnu donne not_found", async () => {
  expect(codeOf(await create({ schoolPublicId: "inconnu" }))).toBe("not_found")
})

it.each([
  { cas: "niveau inconnu", fields: { levelSlug: "cp" }, errors: { level_slug: ["inclusion"] } },
  { cas: "second cycle dans un collège", fields: { schoolPublicId: "college" }, errors: { level_slug: ["not_allowed"] } },
  { cas: "série D fermée à la 6ème", fields: { levelSlug: "6eme" }, errors: { series_slug: ["not_allowed"] } },
  { cas: "série inconnue", fields: { seriesSlug: "z" }, errors: { series_slug: ["inclusion"] } },
  { cas: "série absente", fields: { seriesSlug: null }, errors: { series_slug: ["blank"] } },
])("un placement impossible est refusé sous son champ : $cas", async ({ fields, errors }) => {
  expect(await create(fields)).toEqual(refused("invalid", errors))
  expect(created).toEqual([])
})

it("nom déjà pris dans l'établissement et l'année : conflict sur le nom", async () => {
  expect(await create({ name: "Tle D 1" })).toEqual(refused("conflict", { name: ["taken"] }))
})

it("une classe créée écrit class_created, avec son niveau et son établissement", async () => {
  unwrap(await create())
  expect(eventLog.events).toMatchObject([
    {
      name: "class_created",
      userId: 7,
      role: "team",
      schoolId: 5,
      classroomId: 31,
      dedupKey: "class:31",
      occurredAt: NOW,
      properties: { level: "tle" },
    },
  ])
})

it("un refus n'écrit rien au journal", async () => {
  await create({ schoolPublicId: "inconnu" })
  await create({ actor: TEACHER })
  await create({ name: "Tle D 1" })
  expect(eventLog.events).toEqual([])
})

it("un journal qui échoue ne fait pas échouer la création", async () => {
  eventLog.failNext = true
  unwrap(await create())
  expect(created).toHaveLength(1)
})
