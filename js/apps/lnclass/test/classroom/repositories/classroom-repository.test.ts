import { db, sql, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { JoinCode, JoinCodeExhausted } from "@lnclass/domain/classroom/entities/join-code"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { ClassroomRepository, JOIN_CODE_ATTEMPTS } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import {
  at,
  type ClassroomRow,
  classroomRow,
  countOf,
  createAssignment,
  createExercise,
  createStudent,
  createTeacher,
  later,
} from "./support.ts"

const YEAR = "2026-2027"
const LINK_TOKEN = /^[0-9a-f]{12}$/
const repository = new ClassroomRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())
afterEach(() => void vi.restoreAllMocks())

type World = {
  school: { id: number }
  level: { id: number }
  entity: (name?: string) => Classroom
  classroom: (attributes?: Partial<ClassroomRow>) => Promise<ClassroomRow>
}

const scenario = (run: (world: World) => Promise<void>) =>
  inRollback(async () => {
    const school = await create("schools")
    const level = await create("levels")
    await run({
      school,
      level,
      entity: (name = "Tle D 1") => new Classroom({ schoolId: school.id, levelId: level.id, schoolYear: YEAR, name }),
      classroom: (attributes = {}) => create("classrooms", { school_id: school.id, level_id: level.id, school_year: YEAR, ...attributes }),
    })
  })

/** Un départ : une adhésion close. */
const departed = async (classroom: { id: number }) =>
  create("classroom_students", { classroom_id: classroom.id, student_id: (await createStudent()).id, joined_at: at, left_at: at })

/**
 * La base tire un code déjà pris pour les `times` premières insertions, et compte les essais : une séquence ne revient pas en
 * arrière avec un point de sauvegarde.
 */
async function forceTakenCode(code: string, times: number): Promise<() => Promise<number>> {
  await sql`CREATE SEQUENCE join_code_draws`.execute(db())
  await sql`
    CREATE FUNCTION force_taken_code() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF nextval('join_code_draws') <= ${sql.raw(String(times))} THEN NEW.join_code := ${sql.raw(`'${code}'`)}; END IF;
      RETURN NEW;
    END $$
  `.execute(db())
  await sql`CREATE TRIGGER force_taken_code BEFORE INSERT ON classrooms FOR EACH ROW EXECUTE FUNCTION force_taken_code()`.execute(db())
  return async () => {
    const { rows } = await sql<{ last_value: number }>`SELECT last_value FROM join_code_draws`.execute(db())
    return Number(rows[0]?.last_value)
  }
}

const generated = (world: World, name: string) => ({
  publicId: newPublicId(),
  schoolId: world.school.id,
  schoolYear: YEAR,
  name,
  levelId: world.level.id,
  seriesId: null,
})

const COLLISION = { constraint: "index_classrooms_on_join_code" }

describe("create", () => {
  it(
    "crée une classe avec son lien et son code, et la relit avec ses enseignants et son effectif",
    scenario(async ({ entity }) => {
      const result = await repository.create({ classroom: entity() })
      if (!result.ok) throw new Error(result.code)
      const { id, publicId } = result.value
      const teacher = await createTeacher({ id })
      await createStudent({ id })
      await departed({ id })

      const found = await repository.findByPublicId({ publicId })
      expect(found?.linkToken).toMatch(LINK_TOKEN)
      expect(JoinCode.isValid(found?.joinCode)).toBe(true)
      expect(found?.joinCode).toBe((await classroomRow(id)).join_code)
      expect(found).toMatchObject({ name: "Tle D 1", schoolYear: YEAR, status: "active", maxStudents: 80 })
      expect(found).toMatchObject({ teacherIds: [teacher.id], activeStudentsCount: 1 })
      expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
    }),
  )

  it(
    "un nom déjà pris dans l'école et l'année donne conflict sur le nom",
    scenario(async ({ entity, classroom }) => {
      await classroom({ name: "Tle D 1" })
      expect(await repository.create({ classroom: entity() })).toEqual({ ok: false, code: "conflict", errors: { name: ["taken"] } })
    }),
  )

  it(
    "une collision du code est retentée avec un nouveau tirage, dans un point de sauvegarde",
    scenario(async ({ entity, classroom }) => {
      const taken = await classroom({ name: "6ème 1" })
      const draws = await forceTakenCode(taken.join_code, 1)
      const result = await transaction(() => repository.create({ classroom: entity("Tle D 2") }))
      expect(result).toMatchObject({ ok: true })
      expect(await draws()).toBe(2)
      expect(result.ok && result.value.joinCode).not.toBe(taken.join_code)
      expect(await countOf("classrooms")).toBe(2)
    }),
  )

  it(
    "une collision qui dure au-delà des essais monte, au lieu d'un faux nom pris",
    scenario(async ({ entity, classroom }) => {
      const draws = await forceTakenCode((await classroom()).join_code, 99)
      await expect(repository.create({ classroom: entity("Tle D 2") })).rejects.toMatchObject(COLLISION)
      expect(await draws()).toBe(JOIN_CODE_ATTEMPTS)
      expect(await countOf("classrooms")).toBe(1)
    }),
  )
})

describe("noms", () => {
  it(
    "liste les noms d'une école pour une année",
    scenario(async ({ school, classroom }) => {
      await classroom({ name: "6ème 1" })
      await classroom({ name: "6ème 2", school_year: "2020-2021" })
      expect(await repository.namesIn({ schoolId: school.id, schoolYear: YEAR })).toEqual(new Set(["6ème 1"]))
    }),
  )

  it(
    "liste les noms des classes actives d'un couple niveau et série (CN-07, ADR-0088)",
    scenario(async ({ school, level, classroom }) => {
      const series = await create("series", { name: "D" })
      const inSeries = (name: string, attributes: Partial<ClassroomRow> = {}) => classroom({ series_id: series.id, name, ...attributes })
      await inSeries("Tle D 1")
      await inSeries("Tle D 2")
      await classroom({ name: "Tle 1" })
      await inSeries("Tle D 3", { status: "archived", archived_at: at })
      await inSeries("Tle D 9", { school_year: "2020-2021" })
      await inSeries("Tle D 3", { school_id: (await create("schools")).id })

      const names = async (seriesId: number | null) =>
        (await repository.namesInLevel({ schoolId: school.id, schoolYear: YEAR, levelId: level.id, seriesId })).toSorted()
      expect(await names(series.id)).toEqual(["Tle D 1", "Tle D 2"])
      expect(await names(null)).toEqual(["Tle 1"])
    }),
  )
})

describe("deleteIfUnused", () => {
  it(
    "supprime une classe qui n'a jamais servi (CN-05, ADR-0059)",
    scenario(async ({ classroom }) => {
      const { id } = await classroom()
      expect((await repository.deleteIfUnused({ id })).ok).toBe(true)
      expect(await countOf("classrooms")).toBe(0)
      expect(await repository.deleteIfUnused({ id })).toMatchObject({ code: "not_found" })
    }),
  )

  it(
    "refuse une classe qui a eu un élève, même parti, un enseignant ou une assignation, même archivée (CN-06)",
    scenario(async ({ classroom }) => {
      const [left, taught, assigned] = [await classroom(), await classroom(), await classroom()]
      await departed(left)
      await createTeacher(taught)
      await createAssignment(assigned, await createExercise(), await createTeacher(), { status: "archived" })
      for (const [{ id }, reason] of [
        [left, "has_students"],
        [taught, "has_teachers"],
        [assigned, "has_assignments"],
      ] as const) {
        expect(await repository.deleteIfUnused({ id })).toEqual({ ok: false, code: "conflict", errors: { base: [reason] } })
      }
      expect(await countOf("classrooms")).toBe(3)
    }),
  )

  it(
    "refuse aussi une classe que seule une annonce ou une inscription par son lien retient : jamais une erreur de clé étrangère",
    scenario(async ({ classroom }) => {
      const [announced, joined] = [await classroom(), await classroom()]
      await create("message_classrooms", { classroom_id: announced.id })
      await create("signup_attributions", { classroom_id: joined.id })
      for (const { id } of [announced, joined]) {
        const refused = await transaction(() => repository.deleteIfUnused({ id }))
        expect(refused).toEqual({ ok: false, code: "conflict", errors: { base: ["has_students"] } })
        expect(await db().selectFrom("classrooms").select("id").where("id", "=", id).execute()).toHaveLength(1)
      }
    }),
  )
})

describe("insertGenerated", () => {
  it(
    "insère 1 000 classes générées d'un coup, chacune avec son lien",
    scenario(async (world) => {
      const rows = Array.from({ length: 1000 }, (_, index) => generated(world, `Classe ${index}`))
      expect(await repository.insertGenerated({ rows, at })).toBe(1000)
      const written = await db().selectFrom("classrooms").select(["link_token", "created_at"]).execute()
      expect(new Set(written.map((row) => row.link_token)).size).toBe(1000)
      expect(written.every((row) => row.created_at.getTime() === at.getTime())).toBe(true)
      expect(await repository.insertGenerated({ rows: [], at })).toBe(0)
    }),
  )

  it(
    "un nom pris lève : le rejeu est l'affaire du moteur",
    scenario(async (world) => {
      await world.classroom({ name: "Prise" })
      await expect(repository.insertGenerated({ rows: [generated(world, "Prise")], at })).rejects.toMatchObject({
        constraint: "index_classrooms_on_school_id_and_school_year_and_name",
      })
    }),
  )

  it(
    "une collision du code est retentée : le lot entier est écrit",
    scenario(async (world) => {
      const draws = await forceTakenCode((await world.classroom({ name: "Prise" })).join_code, 1)
      const rows = [0, 1, 2].map((index) => generated(world, `Classe ${index}`))
      expect(await transaction(() => repository.insertGenerated({ rows, at }))).toBe(3)
      expect(await draws()).toBeGreaterThan(3)
      const codes = await db().selectFrom("classrooms").select("join_code").distinct().execute()
      expect(codes).toHaveLength(4)
    }),
  )

  it(
    "une collision qui dure au-delà des essais lève",
    scenario(async (world) => {
      const draws = await forceTakenCode((await world.classroom({ name: "Prise" })).join_code, 99)
      await expect(repository.insertGenerated({ rows: [generated(world, "Classe 0")], at })).rejects.toMatchObject(COLLISION)
      expect(await draws()).toBe(JOIN_CODE_ATTEMPTS)
    }),
  )
})

describe("lien et code", () => {
  it(
    "IL-08 : verrouille une classe par son identifiant public ou par son lien, avec son effectif",
    scenario(async ({ classroom }) => {
      const record = await classroom()
      await createStudent(record)
      const found = { id: record.id, linkToken: record.link_token, activeStudentsCount: 1 }
      expect(await transaction(() => repository.lockByPublicId({ publicId: record.public_id }))).toMatchObject(found)
      expect(await transaction(() => repository.lockByLinkToken({ token: record.link_token }))).toMatchObject(found)
      expect(await repository.lockByPublicId({ publicId: "inconnu" })).toBeNull()
      expect(await repository.lockByLinkToken({ token: "0123456789ab" })).toBeNull()
      expect(await repository.lockByLinkToken({ token: "" })).toBeNull()
    }),
  )

  it(
    "IL-11 : changer le lien tire un nouveau jeton et invalide l'ancien",
    scenario(async ({ classroom }) => {
      const { id, link_token: old } = await classroom()
      const fresh = await repository.rotateLinkToken({ id })
      expect(fresh).toMatch(LINK_TOKEN)
      expect(fresh).not.toBe(old)
      expect((await classroomRow(id)).link_token).toBe(fresh)
      expect(await repository.lockByLinkToken({ token: old })).toBeNull()
    }),
  )

  it(
    "CA-B1 : findByJoinCode rend la classe du code, archivée comprise ; null pour un code mal formé ou inconnu",
    scenario(async ({ classroom }) => {
      const record = await classroom({ join_code: "k7m4q2" })
      const archived = await classroom({ status: "archived", archived_at: at, join_code: "k7m4q3" })
      expect(await repository.findByJoinCode({ code: "k7m4q2" })).toMatchObject({ publicId: record.public_id, joinCode: "k7m4q2" })
      expect((await repository.findByJoinCode({ code: "k7m4q3" }))?.publicId).toBe(archived.public_id)
      for (const code of ["", "ABCDEF", "K7M4Q2", "k7m4q", "k7m4qz2", "k7m 4qz", "000000", "zzzzzz"]) {
        expect(await repository.findByJoinCode({ code })).toBeNull()
      }
    }),
  )

  it(
    "CA-B1 : changer le lien et le code invalide les anciens",
    scenario(async ({ classroom }) => {
      const before = await classroom()
      const fresh = await repository.regenerateLinkAndCode({ id: before.id })
      expect(fresh.linkToken).toMatch(LINK_TOKEN)
      expect(JoinCode.isValid(fresh.joinCode)).toBe(true)
      expect(fresh.linkToken).not.toBe(before.link_token)
      expect(fresh.joinCode).not.toBe(before.join_code)
      const after = await classroomRow(before.id)
      expect([after.link_token, after.join_code]).toEqual([fresh.linkToken, fresh.joinCode])
      expect(after.link_token_rotated_at).not.toBeNull()
      expect(await repository.lockByLinkToken({ token: before.link_token })).toBeNull()
      expect(await repository.findByJoinCode({ code: before.join_code })).toBeNull()
      expect((await repository.findByJoinCode({ code: fresh.joinCode }))?.publicId).toBe(before.public_id)
    }),
  )

  it(
    "CA-B1 : le nouveau code évite les codes pris, cinq essais au plus",
    scenario(async ({ classroom }) => {
      const { id } = await classroom()
      const { join_code: taken } = await classroom()
      const generate = vi.spyOn(JoinCode, "generate").mockReturnValue(taken)
      generate.mockReturnValueOnce(taken).mockReturnValueOnce(taken).mockReturnValueOnce("k7m4q2")
      expect((await repository.regenerateLinkAndCode({ id })).joinCode).toBe("k7m4q2")

      generate.mockClear()
      await expect(repository.regenerateLinkAndCode({ id })).rejects.toThrow(JoinCodeExhausted)
      expect(generate).toHaveBeenCalledTimes(5)
      expect((await classroomRow(id)).join_code).toBe("k7m4q2")
    }),
  )

  it(
    "B-020 : un code pris entre le tirage et l'écriture est retiré avec un nouveau tirage",
    scenario(async ({ classroom }) => {
      const { id } = await classroom()
      const taken = await classroom()
      vi.spyOn(JoinCode, "generateFree").mockResolvedValueOnce(taken.join_code).mockResolvedValueOnce("k7m4q2")
      expect((await repository.regenerateLinkAndCode({ id })).joinCode).toBe("k7m4q2")
      expect((await classroomRow(id)).join_code).toBe("k7m4q2")
      expect((await classroomRow(taken.id)).join_code).toBe(taken.join_code)
    }),
  )
})

describe("archivage (ADR-0088)", () => {
  it(
    "archive une classe peuplée sans toucher à ses liens, puis la restaure à l'identique",
    scenario(async ({ classroom }) => {
      const record = await classroom()
      const { id } = record
      await createStudent(record)
      await createAssignment(record, await createExercise(), await createTeacher(record))
      const counts = () =>
        Promise.all((["classroom_students", "teacher_classrooms", "classroom_assignments"] as const).map((table) => countOf(table)))
      const base = (reason: string) => ({ ok: false, code: "conflict", errors: { base: [reason] } })

      expect((await repository.archive({ id, at })).ok).toBe(true)
      expect(await classroomRow(id)).toMatchObject({ status: "archived", archived_at: at })
      expect(await counts()).toEqual([1, 1, 1])
      expect(await repository.archive({ id, at })).toEqual(base("already_archived"))

      expect((await repository.restore({ id, at })).ok).toBe(true)
      expect(await classroomRow(id)).toMatchObject({ status: "active", archived_at: null })
      expect(await counts()).toEqual([1, 1, 1])
      expect(await repository.restore({ id, at })).toEqual(base("not_archived"))
      expect(await repository.archive({ id: 0, at })).toMatchObject({ code: "not_found" })
      expect(await repository.restore({ id: 0, at })).toMatchObject({ code: "not_found" })
    }),
  )

  it(
    "archive les classes actives d'un niveau, d'une année et d'un seul établissement, et les compte",
    scenario(async ({ school, level, classroom }) => {
      const mine = [await classroom({ name: "6ème 1" }), await classroom({ name: "6ème 2" })]
      const already = await classroom({ name: "6ème 3", status: "archived", archived_at: later(-1) })
      const elsewhere = [
        await classroom({ level_id: (await create("levels")).id }),
        await classroom({ school_id: (await create("schools")).id }),
        await classroom({ school_year: "2020-2021" }),
      ]
      expect(await repository.archiveLevel({ schoolId: school.id, schoolYear: YEAR, levelId: level.id, at })).toBe(2)
      for (const { id } of mine) expect((await classroomRow(id)).status).toBe("archived")
      expect((await classroomRow(already.id)).archived_at).toEqual(later(-1))
      for (const { id } of elsewhere) expect((await classroomRow(id)).status).toBe("active")
    }),
  )

  it(
    "relit la date d'archivage dans l'entité",
    scenario(async ({ classroom }) => {
      const { public_id: publicId } = await classroom({ status: "archived", archived_at: at })
      expect(await repository.findByPublicId({ publicId })).toMatchObject({ isArchived: true, archivedAt: at })
    }),
  )
})

describe("updateSettings (ADR-0098)", () => {
  it(
    "écrit le nom et le plafond d'une classe active, et rend l'état d'avant",
    scenario(async ({ classroom }) => {
      const record = await classroom({ name: "6ème 3" })
      for (let index = 0; index < 3; index++) await createStudent(record)
      expect(await repository.updateSettings({ id: record.id, name: "6ème A", maxStudents: 3 })).toMatchObject({
        ok: true,
        value: { before: { name: "6ème 3", maxStudents: 80 }, after: { name: "6ème A", maxStudents: 3, activeStudentsCount: 3 } },
      })
      expect(await classroomRow(record.id)).toMatchObject({ name: "6ème A", max_students: 3 })
    }),
  )

  it(
    "refuse un plafond sous l'effectif présent ; un élève parti ne compte pas",
    scenario(async ({ classroom }) => {
      const record = await classroom({ name: "6ème 3" })
      for (let index = 0; index < 4; index++) await createStudent(record)
      await departed(record)
      const update = (maxStudents: number) => repository.updateSettings({ id: record.id, name: "6ème 3", maxStudents })
      expect(await update(3)).toEqual({ ok: false, code: "conflict", errors: { max_students: [{ code: "below_headcount", count: 4 }] } })
      expect((await classroomRow(record.id)).max_students).toBe(80)
      expect((await update(4)).ok).toBe(true)
    }),
  )

  it(
    "refuse une classe archivée et une classe inconnue",
    scenario(async ({ classroom }) => {
      const { id } = await classroom({ name: "6ème 3", status: "archived", archived_at: at })
      const update = (target: number) => repository.updateSettings({ id: target, name: "6ème A", maxStudents: 90 })
      expect(await update(id)).toEqual({ ok: false, code: "conflict", errors: { base: ["archived"] } })
      expect((await classroomRow(id)).name).toBe("6ème 3")
      expect(await update(0)).toMatchObject({ code: "not_found" })
    }),
  )

  it(
    "refuse un nom pris, même par une classe archivée, sans casser la transaction",
    scenario(async ({ classroom }) => {
      await classroom({ name: "6ème A", status: "archived", archived_at: at })
      await classroom({ name: "6ème B", school_id: (await create("schools")).id })
      const { id } = await classroom({ name: "6ème 3" })
      await transaction(async () => {
        const taken = await repository.updateSettings({ id, name: "6ème A", maxStudents: 80 })
        expect(taken).toEqual({ ok: false, code: "conflict", errors: { suffix: ["taken"] } })
        expect((await repository.updateSettings({ id, name: "6ème B", maxStudents: 80 })).ok).toBe(true)
      })
      expect((await classroomRow(id)).name).toBe("6ème B")
    }),
  )
})
