import { db, isUniqueViolation, transaction } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { School, type SchoolAttributes } from "@lnclass/domain/school/entities/school"
import type { Result } from "@lnclass/domain/shared/result"
import { describe, expect, it } from "vitest"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import {
  AT,
  addTeacherSchool,
  after,
  DAY,
  HOUR,
  person,
  schoolAdmin,
  student,
  teacher,
  withDatabase,
} from "../../identity/repositories/support.ts"

const repository = new SchoolRepository()
const YEAR = "2026-2027"
const unwrap = (result: Result<School>): School => {
  if (!result.ok) throw new Error(JSON.stringify(result))
  return result.value
}
const base = { name: "Lycée Classique", sigle: "LCA", schoolType: "public", cycle: "both", status: "active", schoolCode: "k7m4qz" }
const entity = async (attributes: SchoolAttributes = {}) =>
  new School({ ...base, drenaId: attributes.drenaId ?? (await create("drenas")).id, ...attributes })
const row = (id: number) => db().selectFrom("schools").selectAll().where("id", "=", id).executeTakeFirst()
const found = async (id: number) => unwrap({ ok: true, value: (await repository.findById({ id })) as School })
const attachments = (teacherId: number) =>
  db()
    .selectFrom("teacher_schools")
    .select(["school_id", "primary", "created_at"])
    .where("teacher_id", "=", teacherId)
    .orderBy("id")
    .execute()
const schools = async (size: number) => {
  const rows = [await create("schools")]
  while (rows.length < size) rows.push(await create("schools"))
  return rows.map((school) => school.id)
}

withDatabase()

describe("SchoolRepository : lire et écrire", () => {
  it(
    "crée puis retrouve un établissement par publicId",
    inRollback(async () => {
      const school = await entity()
      const { publicId, id } = unwrap(await repository.create({ school }))
      expect(publicId).toHaveLength(14)
      expect(await repository.findByPublicId({ publicId })).toEqual(new School({ ...base, id, publicId, drenaId: school.drenaId }))
      expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
    }),
  )

  it(
    "CP-09, CE-10 : les codes nationaux et les codes d'établissement pris",
    inRollback(async () => {
      await create("schools", { national_code: "012345", school_code: "k7m4qz" })
      await create("schools", { national_code: null, school_code: "abc234" })
      expect(await repository.takenNationalCodes()).toEqual(new Set(["012345"]))
      expect(await repository.takenSchoolCodes()).toEqual(new Set(["k7m4qz", "abc234"]))
    }),
  )

  it(
    "CP-10 : un code national déjà pris est un conflit sur le code national, pas sur le nom",
    inRollback(async () => {
      await create("schools", { national_code: "012345" })
      const school = await found((await create("schools")).id)
      const refused = await repository.update({ school: new School({ ...school, nationalCode: "012345" }) })
      expect(refused).toMatchObject({ code: "conflict", errors: { national_code: ["taken"] } })
      expect(unwrap(await repository.update({ school: new School({ ...school, nationalCode: "023456" }) })).nationalCode).toBe("023456")
    }),
  )

  it(
    "CP-07, CE-01 : par id ou par code, quel que soit le statut ; null pour un inconnu",
    inRollback(async () => {
      const draft = await create("schools", { status: "draft" })
      const inactive = await create("schools", { status: "inactive", school_code: "abc234" })
      expect(await repository.findById({ id: draft.id })).toMatchObject({ id: draft.id, status: "draft" })
      expect(await repository.findById({ id: 0 })).toBeNull()
      expect(await repository.findBySchoolCode({ schoolCode: "abc234" })).toMatchObject({
        publicId: inactive.public_id,
        status: "inactive",
      })
      expect(await repository.findBySchoolCode({ schoolCode: "zzz999" })).toBeNull()
    }),
  )

  it(
    "CE-07 : remplace le code et date la régénération ; un code déjà pris donne conflict sans rien changer",
    inRollback(async () => {
      const { id, public_id } = await create("schools", { school_code: "k7m4qz" })
      await create("schools", { school_code: "abc234" })
      const replaced = unwrap(await repository.replaceSchoolCode({ id, schoolCode: "xyz789", at: AT }))
      expect([replaced.schoolCode, replaced.publicId]).toEqual(["xyz789", public_id])
      expect(await repository.replaceSchoolCode({ id, schoolCode: "abc234", at: after(HOUR) })).toMatchObject({
        code: "conflict",
        errors: {},
      })
      expect(await row(id)).toMatchObject({ school_code: "xyz789", school_code_rotated_at: AT })
      await expect(repository.replaceSchoolCode({ id: 0, schoolCode: "mnp234", at: AT })).rejects.toThrow()
    }),
  )

  it(
    "met à jour un établissement sans toucher à son code ; inchangé, il n'est pas redaté",
    inRollback(async () => {
      const { id } = unwrap(await repository.create({ school: await entity() }))
      const before = await row(id)
      const same = await found(id)
      expect((await repository.update({ school: same })).ok).toBe(true)
      expect(await row(id)).toEqual(before)
      const school = new School({ ...same, schoolCode: null, schoolType: "mixed", name: "Lycée Classique d'Abidjan" })
      expect((await repository.update({ school })).ok).toBe(true)
      expect(await row(id)).toMatchObject({ school_type: "mixed", name: "Lycée Classique d'Abidjan", school_code: "k7m4qz" })
      await expect(repository.update({ school: await entity({ id: 0 }) })).rejects.toThrow()
    }),
  )

  it(
    "un nom déjà pris dans la DRENA donne conflict",
    inRollback(async () => {
      const first = unwrap(await repository.create({ school: await entity() }))
      const again = await repository.create({ school: await entity({ drenaId: first.drenaId, schoolCode: "abc234" }) })
      expect(again).toMatchObject({ code: "conflict", errors: { name: ["taken"] } })
    }),
  )
})

describe("SchoolRepository.deleteIfUnreferenced", () => {
  it(
    "supprime un établissement, ses classes inutilisées et les matières d'un enseignant parti (ADR-0103)",
    inRollback(async () => {
      const school = await create("schools")
      await create("classrooms", { school_id: school.id })
      const user = await teacher({ school })
      await db().deleteFrom("teacher_schools").where("teacher_id", "=", user.id).execute()
      expect((await repository.deleteIfUnreferenced({ id: school.id })).ok).toBe(true)
      expect(await row(school.id)).toBeUndefined()
      expect(await db().selectFrom("classrooms").select("id").execute()).toEqual([])
      expect(await db().selectFrom("teacher_school_materials").select("id").execute()).toEqual([])
    }),
  )

  const classroom = async (school_id: number) => ({ classroom_id: (await create("classrooms", { school_id })).id })
  it.each<[string, (school: { id: number }) => Promise<unknown>]>([
    [
      "un élève d'une classe",
      async ({ id }) => create("classroom_students", { ...(await classroom(id)), student_id: (await student()).id }),
    ],
    ["un enseignant d'une classe", async ({ id }) => create("teacher_classrooms", await classroom(id))],
    ["une assignation d'une classe", async ({ id }) => create("classroom_assignments", await classroom(id))],
    ["un enseignant rattaché", (school) => teacher({ school })],
    ["une invitation", ({ id }) => create("invitations", { kind: "school_staff", team_role: null, school_id: id, position: "deputy" })],
    ["une direction archivée (B-003)", (school) => schoolAdmin({ school, archivedAt: AT })],
    ["un départ d'enseignant (B-003)", ({ id }) => create("teacher_school_departures", { school_id: id })],
    ["une annonce (B-003)", ({ id }) => create("messages", { audience: "classrooms", school_id: id })],
    [
      "une demande, même refusée (B1)",
      ({ id }) => create("school_join_requests", { school_id: id, status: "rejected", decided_at: AT, decided_via: "team" }),
    ],
    ["un parrainage (B1)", ({ id }) => create("referrals", { school_id: id })],
    // Ces trois-là ne sont pas dans la liste lue avant : seule leur clé étrangère les défend.
    ["un point relais", ({ id }) => create("billing_relay_point_schools", { school_id: id })],
    ["une carte d'activation", ({ id }) => create("billing_activation_cards", { school_id: id })],
    ["l'annonce d'une autre école à sa classe", async ({ id }) => create("message_classrooms", await classroom(id))],
  ])("refuse de supprimer un établissement référencé par %s", async (_reference, make) => {
    await inRollback(async () => {
      const school = await create("schools")
      await make(school)
      const refused = await repository.deleteIfUnreferenced({ id: school.id })
      expect(refused).toMatchObject({ code: "conflict", errors: { base: ["referenced"] } })
      expect(await row(school.id)).toBeDefined()
    })()
  })
})

describe("SchoolRepository : écritures et lectures en masse", () => {
  const line = (drenaId: number, name: string, schoolCode: string, attributes = {}) => ({
    ...{ publicId: `P${schoolCode}`.padEnd(14, "1"), drenaId, name, sigle: null, schoolType: "public", cycle: "both" },
    ...{ status: "active", nationalCode: null, schoolCode, ...attributes },
  })

  it(
    "donne les clés de doublon (DRENA, nom normalisé) des DRENA demandées",
    inRollback(async () => {
      const { drena_id } = await create("schools", { name: "Lycée  Moderne de Cocody" })
      await create("schools", { name: "Collège ailleurs" })
      expect(await repository.existingKeys({ drenaIds: [drena_id] })).toEqual([[drena_id, "lycee moderne de cocody"]])
      expect(await repository.existingKeys({ drenaIds: [] })).toEqual([])
    }),
  )

  it(
    "insère en masse et renvoie de quoi générer les classes",
    inRollback(async () => {
      const { id: drenaId } = await create("drenas")
      const rows = [
        line(drenaId, "Lycée A", "k7m4qz", { schoolType: "private" }),
        line(drenaId, "Collège B", "abc234", { schoolType: "private", cycle: "first", nationalCode: "012345" }),
      ]
      const inserted = await repository.insertMany({ rows, at: AT })
      expect(inserted.map(({ id: _id, ...rest }) => rest)).toEqual(
        rows.map(({ publicId, name, schoolType, cycle }) => ({ publicId, drenaId, name, schoolType, cycle })),
      )
      const written = await db().selectFrom("schools").select(["id", "school_code", "national_code", "created_at"]).orderBy("id").execute()
      expect(written).toEqual([
        { id: inserted[0]?.id, school_code: "k7m4qz", national_code: null, created_at: AT },
        { id: inserted[1]?.id, school_code: "abc234", national_code: "012345", created_at: AT },
      ])
      expect(await repository.insertMany({ rows: [], at: AT })).toEqual([])
    }),
  )

  it(
    "une insertion en masse qui heurte un index unique lève",
    inRollback(async () => {
      const { drena_id } = await create("schools", { name: "Lycée A", school_code: "k7m4qz" })
      for (const taken of [line(drena_id, "Lycée A", "abc234"), line(drena_id, "Lycée C", "k7m4qz")]) {
        const write = () => repository.insertMany({ rows: [taken], at: AT })
        await expect(transaction(write, { requiresNew: true }), taken.name).rejects.toSatisfy(isUniqueViolation)
      }
    }),
  )

  it(
    "GC-05 : candidats de la génération, actifs ou brouillons, sans aucune classe de l'année, par id (ADR-0056)",
    inRollback(async () => {
      const active = await create("schools")
      const draft = await create("schools", { status: "draft", school_type: "private", cycle: "first" })
      await create("schools", { status: "inactive" })
      const archived = await create("schools")
      await create("classrooms", { school_id: archived.id, status: "archived", school_year: YEAR })
      const lastYear = await create("schools")
      await create("classrooms", { school_id: lastYear.id, school_year: "2025-2026" })
      const equipped = await create("schools")
      await create("classrooms", { school_id: equipped.id, school_year: YEAR })
      const candidates = async (afterId = 0, limit = 10, schoolYear = YEAR) =>
        (await repository.withoutClassrooms({ schoolYear, afterId, limit })).map((school) => school.id)
      expect(await candidates()).toEqual([active.id, draft.id, lastYear.id])
      expect(await candidates(0, 1)).toEqual([active.id])
      expect(await candidates(draft.id)).toEqual([lastYear.id])
      expect(await candidates(draft.id, 10, "2020-2021")).toEqual([archived.id, lastYear.id, equipped.id])
      expect((await repository.withoutClassrooms({ schoolYear: YEAR, afterId: active.id, limit: 1 }))[0]).toEqual({
        id: draft.id,
        publicId: draft.public_id,
        drenaId: draft.drena_id,
        name: draft.name,
        schoolType: "private",
        cycle: "first",
      })
    }),
  )

  it(
    "firstCycleAfter : le premier cycle seul, actif ou brouillon, par id après celui donné",
    inRollback(async () => {
      const first = await create("schools", { cycle: "first" })
      const second = await create("schools", { cycle: "first", status: "draft" })
      await create("schools", { cycle: "first", status: "inactive" })
      await create("schools", { cycle: "both" })
      const ids = async (afterId: number, limit = 10) => (await repository.firstCycleAfter({ afterId, limit })).map((school) => school.id)
      expect(await ids(0)).toEqual([first.id, second.id])
      expect(await ids(0, 1)).toEqual([first.id])
      expect(await ids(first.id)).toEqual([second.id])
    }),
  )
})

describe("SchoolRepository : rattachements des enseignants", () => {
  const within = (teacherId: number, schoolId: number, cap = 3) => repository.attachTeacherWithinCap({ teacherId, schoolId, cap, at: AT })

  it(
    "rattache un enseignant ; une seconde école principale donne conflict (ADR-0030)",
    inRollback(async () => {
      const teacherId = (await person("teacher")).id
      const [first = 0, second = 0] = await schools(2)
      const attach = (schoolId: number, primary: boolean) => repository.attachTeacher({ teacherId, schoolId, primary, at: AT })
      expect((await attach(first, true)).ok).toBe(true)
      expect(await attach(second, true)).toMatchObject({ code: "conflict", errors: {} })
      expect((await attach(second, false)).ok).toBe(true)
      expect(await repository.primarySchoolIdFor({ teacherId })).toBe(first)
      expect(await repository.primarySchoolIdFor({ teacherId: (await person("teacher")).id })).toBeNull()
    }),
  )

  it(
    "detachTeacher retire le rattachement à cet établissement seulement, et compte les lignes (ADR-0071 §4.5)",
    inRollback(async () => {
      const [here, elsewhere] = [await create("schools"), await create("schools")]
      const [user, colleague] = [await teacher({ school: here }), await teacher({ school: here })]
      await addTeacherSchool(user, elsewhere)
      const detach = () => repository.detachTeacher({ teacherId: user.id, schoolId: here.id })
      expect(await detach()).toBe(1)
      expect((await attachments(user.id)).map((attached) => attached.school_id)).toEqual([elsewhere.id])
      expect(await attachments(colleague.id)).toHaveLength(1)
      expect(await detach()).toBe(0)
    }),
  )

  it(
    "attachTeacherWithinCap : sous le plafond, sans doublon, le premier est principal (ADR-0094 §4.5)",
    inRollback(async () => {
      const { id } = await teacher({ school: null })
      const [first = 0, second = 0, third = 0, fourth = 0] = await schools(4)
      expect(await within(id, first)).toMatchObject({ ok: true, value: true })
      expect(await within(id, second)).toMatchObject({ ok: true, value: false })
      expect(await within(id, second)).toMatchObject({ code: "conflict", errors: { base: ["already_attached"] } })
      expect((await within(id, third)).ok).toBe(true)
      expect(await within(id, fourth)).toMatchObject({ code: "conflict", errors: { base: ["schools_limit"] } })
      expect(await attachments(id)).toEqual([
        { school_id: first, primary: true, created_at: AT },
        { school_id: second, primary: false, created_at: AT },
        { school_id: third, primary: false, created_at: AT },
      ])
    }),
  )

  it(
    "attachTeacherWithinCap traduit une violation de l'index unique, venue d'un chemin sans verrou, en conflict",
    inRollback(async () => {
      const teacherId = (await teacher({ school: null })).id
      const [first = 0, second = 0] = await schools(2)
      class Overtaken extends SchoolRepository {
        protected override async insertAttachment(input: { teacherId: number; schoolId: number; primary: boolean; at: Date }) {
          await super.insertAttachment({ ...input, schoolId: first })
          await super.insertAttachment(input)
        }
      }
      const result = await new Overtaken().attachTeacherWithinCap({ teacherId, schoolId: second, cap: 3, at: AT })
      expect(result).toMatchObject({ code: "conflict", errors: { base: ["already_attached"] } })
      expect(await attachments(teacherId)).toEqual([])
    }),
  )

  it(
    "attachTeacherWithinCap ne compte que les établissements de cet enseignant",
    inRollback(async () => {
      const school = await create("schools")
      for (let index = 0; index < 3; index++) await teacher({ school })
      expect((await within((await teacher()).id, school.id, 2)).ok).toBe(true)
    }),
  )

  it(
    "schoolIdsFor : le principal d'abord, puis par date de rattachement",
    inRollback(async () => {
      const user = await teacher({ school: null })
      const [older = 0, primary = 0, newer = 0] = await schools(3)
      await addTeacherSchool(user, { id: newer }, { at: after(2 * DAY) })
      await addTeacherSchool(user, { id: older })
      await addTeacherSchool(user, { id: primary }, { primary: true, at: after(DAY) })
      expect(await repository.schoolIdsFor({ teacherId: user.id })).toEqual([primary, older, newer])
      expect(await repository.schoolIdsFor({ teacherId: (await teacher({ school: null })).id })).toEqual([])
    }),
  )

  it(
    "promotePrimary garde un principal restant, sinon marque le plus ancien",
    inRollback(async () => {
      const user = await teacher({ school: null })
      const teacherId = user.id
      const [primary = 0, older = 0, newer = 0] = await schools(3)
      await addTeacherSchool(user, { id: newer }, { at: after(2 * DAY) })
      await addTeacherSchool(user, { id: older }, { at: after(DAY) })
      await addTeacherSchool(user, { id: primary }, { primary: true })
      expect(await repository.promotePrimary({ teacherId })).toBe(primary)
      await repository.detachTeacher({ teacherId, schoolId: primary })
      expect(await repository.promotePrimary({ teacherId })).toBe(older)
      expect((await attachments(teacherId)).map((attached) => [attached.school_id, attached.primary])).toEqual([
        [newer, false],
        [older, true],
      ])
      expect(await repository.promotePrimary({ teacherId: (await teacher({ school: null })).id })).toBeNull()
    }),
  )
})
