import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Upload } from "@lnclass/domain/catalog/dtos/import-upload-input"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { Drena } from "@lnclass/domain/school/entities/drena"
import { SchoolCode } from "@lnclass/domain/school/entities/school-code"
import { sql } from "kysely"
import { afterEach, describe, expect, it, vi } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { IMPORT_JOBS } from "#server/infrastructure/catalog/repositories/import-queue.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import generateJob from "#server/jobs/classroom/generate-missing-classrooms.job.ts"
import drenasJob from "#server/jobs/school/import-drenas.job.ts"
import regenerateJob from "#server/jobs/school/regenerate-school-codes.job.ts"
import { fetch, lastSchoolYear, createClassroom as newClassroom, schoolYear, seedClassroomPlan } from "../../catalog/queries/support.ts"
import { FIXTURES, importReport, row, rows, seedReferential, testDatabase, testStorage } from "../../catalog/repositories/support.ts"

testDatabase()
testStorage()
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
})

const RAILS = join(FIXTURES, "../../..")
const author = () => create("users", { role: "team", team_role: "admin" })

describe.each([
  ["drenas", drenasJob, "school/import_drenas"],
  ["classrooms", generateJob, "classroom/generate_missing_classrooms"],
  ["school_codes", regenerateJob, "school/regenerate_school_codes"],
] as const)("la tâche du genre « %s »", (kind, job, name) => {
  it("est celle du genre, une seule à la fois ; son verrou tombe avec la limite d'un rapport", () => {
    expect(job).toMatchObject({ name, exclusive: true, expireInSeconds: StartImport.STALE_AFTER })
    expect(IMPORT_JOBS[kind]).toBe(name)
  })

  it(
    "un rapport déjà pris laisse au journal son id et le motif (B-043)",
    inRollback(async () => {
      const lines: Record<string, unknown>[] = []
      captureLogs((line) => lines.push(JSON.parse(line)))
      const generated = kind === "drenas" ? {} : { checksum_sha256: null }
      const { id } = await importReport({ kind, ...generated, status: "completed", finished_at: new Date() })
      await job.perform({ reportId: id })
      expect(lines).toMatchObject([{ level: "warn", event: "use_case_failed", job: name, reportId: id, reason: "conflict" }])
    }),
  )
})

/** Le plan des établissements privés, que le plan de base des tests (public seul) ne sème pas. */
const seedPrivatePlan = () =>
  sql`INSERT INTO classroom_plan_entries (school_type, level_id, series_id, count, created_at, updated_at)
    SELECT 'private', levels.id, series.id, plan.count, now(), now()
      FROM (VALUES ('6eme', NULL, 2), ('5eme', NULL, 2), ('4eme', NULL, 4), ('3eme', NULL, 4), ('2nde', 'a', 3), ('2nde', 'c', 3),
                   ('1ere', 'a1', 3), ('1ere', 'a2', 3), ('1ere', 'c', 3), ('1ere', 'd', 3),
                   ('tle', 'c', 1), ('tle', 'd', 3), ('tle', 'a1', 2), ('tle', 'a2', 2)) plan(level, series, count)
      JOIN levels ON levels.slug = plan.level LEFT JOIN series ON series.slug = plan.series`.execute(db())

describe("les classes manquantes", () => {
  const world = async () => {
    const { levels } = await seedReferential()
    await seedClassroomPlan()
    await seedPrivatePlan()
    const drena = await create("drenas", { name: "Abidjan 2" })
    const { id: imported_by_id } = await author()
    const school = (name: string, given: object = {}) => create("schools", { drena_id: drena.id, name, ...given })
    const run = async () => {
      const { id } = await importReport({ kind: "classrooms", checksum_sha256: null, imported_by_id })
      await generateJob.perform({ reportId: id })
      return row("import_reports", id)
    }
    // Un niveau du référentiel : un niveau créé à la volée serait hors plan (ADR-0058).
    const createClassroom = (given: Parameters<typeof newClassroom>[0]) => newClassroom({ level_id: fetch(levels, "6eme").id, ...given })
    return { school, run, createClassroom, imported_by_id }
  }
  const classroomsOf = (school: { id: number }) =>
    db().selectFrom("classrooms").select(["id", "name", "school_year"]).where("school_id", "=", school.id).orderBy("name").execute()

  it(
    "les établissements sans classe de l'année reçoivent le plan de l'import ; les autres ne changent pas",
    inRollback(async () => {
      const { school, run, createClassroom, imported_by_id } = await world()
      const lycee = await school("Lycée Moderne de Cocody")
      const college = await school("Collège Saint Paul", { school_type: "private", cycle: "first" })
      const draft = await school("Lycée brouillon", { school_type: "mixed", status: "draft" })
      const inactive = await school("Lycée fermé", { status: "inactive" })
      const equipped = await school("Lycée doté")
      const kept: number[] = []
      for (const index of [1, 2, 3]) kept.push((await createClassroom({ school_id: equipped.id, name: `Classe ${index}` })).id)
      const archived = await school("Lycée archivé")
      await createClassroom({ school_id: archived.id, status: "archived" })
      const old = await school("Lycée de l'an dernier")
      await createClassroom({ school_id: old.id, school_year: lastSchoolYear })

      const report = await run()
      expect(report).toMatchObject({ status: "completed", total_count: 4, imported_count: 4, skipped_count: 0, error_count: 0 })
      expect(report.details).toEqual({ classrooms_created: 77 + 12 + 38 + 77 })
      const counts: number[] = []
      for (const one of [lycee, college, draft, inactive, old, archived]) counts.push((await classroomsOf(one)).length)
      expect(counts).toEqual([77, 12, 38, 0, 78, 1])
      expect((await classroomsOf(equipped)).map(({ id }) => id)).toEqual(kept)
      expect(new Set((await classroomsOf(lycee)).map(({ school_year }) => school_year))).toEqual(new Set([schoolYear]))
      const all = await rows("classrooms")
      expect(new Set(all.map(({ link_token }) => link_token)).size).toBe(all.length)
      expect((await rows("audit_events")).filter(({ action }) => action === "import.run")).toMatchObject([
        { actor_id: imported_by_id, subject_id: report.id },
      ])
    }),
  )

  it(
    "BC-06 : le plan est lu en base, tel que l'équipe l'a laissé ; un second passage n'écrit rien",
    inRollback(async () => {
      const { school, run } = await world()
      const lycee = await school("Lycée Moderne")
      await db()
        .updateTable("classroom_plan_entries")
        .set({ count: 1 })
        .where("level_id", "in", db().selectFrom("levels").select("id").where("slug", "=", "tle"))
        .where("series_id", "in", db().selectFrom("series").select("id").where("slug", "=", "d"))
        .execute()
      await run()
      const names = (await classroomsOf(lycee)).map(({ name }) => name)
      expect(names).toHaveLength(77 - 5)
      expect(names.filter((name) => name.startsWith("Tle D"))).toEqual(["Tle D 1"])
      expect(await run()).toMatchObject({ status: "completed", total_count: 0 })
      expect(await classroomsOf(lycee)).toHaveLength(72)
    }),
  )
})

describe("l'import des DRENA", () => {
  const document = (names: readonly string[], given: object = {}) => ({
    format: "lnclass.drenas",
    version: 1,
    drenas: names.map((name) => ({ name })),
    ...given,
  })
  const run = async (content: object) => {
    const { id } = await importReport({ kind: "drenas", imported_by_id: (await author()).id })
    const upload = new Upload({ content: new TextEncoder().encode(JSON.stringify(content)), filename: "drenas.json" })
    await new ImportFileStore().attach({ reportId: id, files: [upload] })
    await drenasJob.perform({ reportId: id })
    return row("import_reports", id)
  }

  it(
    "DR-02 : le fichier livré crée 41 DRENA, code tiré du nom ; le rejouer n'ajoute rien",
    inRollback(async () => {
      const seeds = await readFile(join(RAILS, "db/seeds/data/drenas.yml"), "utf8")
      const names = [...seeds.matchAll(/^- "?(.+?)"?$/gm)].map(([, name = ""]) => name)
      expect(names).toHaveLength(41)
      const first = await run(document(names))
      expect(first).toMatchObject({ status: "completed", total_count: 41, imported_count: 41, skipped_count: 0, error_count: 0 })
      expect(first.details).toEqual({})
      const created = new Map((await rows("drenas")).map(({ name, slug }) => [name, slug]))
      expect(created).toEqual(new Map(names.map((name) => [name, Drena.slugFor(name)])))
      expect([...created.values()].every((slug) => slug.startsWith("drena-"))).toBe(true)
      expect(await run(document(names))).toMatchObject({ status: "completed", total_count: 41, imported_count: 0, skipped_count: 41 })
      expect(await rows("drenas")).toHaveLength(41)
    }),
  )

  it(
    "DR-06 : un autre format, une autre version ou 501 lignes : rapport rejeté, aucune DRENA",
    inRollback(async () => {
      expect(await run(document(["Man"], { format: "lnclass.schools" }))).toMatchObject({
        status: "rejected",
        import_errors: [{ path: "format" }],
      })
      expect(await run(document(["Man"], { version: 2 }))).toMatchObject({ status: "rejected", import_errors: [{ path: "version" }] })
      const oversized = await run(document(Array.from({ length: 501 }, (_, index) => `DRENA ${index + 1}`)))
      expect(oversized.status).toBe("rejected")
      expect(oversized.import_errors).toEqual([{ path: "drenas", code: "too_many_roots", params: { max: 500, count: 501 } }])
      expect(await rows("drenas")).toEqual([])
    }),
  )
})

describe("les codes d'établissement d'une sélection", () => {
  const LAUNCH = new Date(Math.floor(Date.now() / 1000) * 1000 - 60_000)
  const before = new Date(LAUNCH.getTime() - 86_400_000)
  const world = async () => {
    const abidjan = await create("drenas", { name: "Abidjan 1" })
    const { id: imported_by_id } = await author()
    const school = (given: object = {}) => create("schools", { drena_id: abidjan.id, created_at: before, ...given })
    const report = (expected_count = 0) =>
      importReport({
        kind: "school_codes",
        checksum_sha256: null,
        imported_by_id,
        created_at: LAUNCH,
        details: { selection: { drena: abidjan.public_id, school_year: null }, expected_count },
      })
    return { school, report, imported_by_id }
  }
  const schoolRow = async ({ id }: { id: number }) => {
    const found = (await rows("schools")).find((one) => one.id === id)
    if (!found) throw new Error("établissement absent")
    return found
  }
  const changes = async () => (await rows("audit_events")).filter(({ action }) => action === "school.changed")

  it(
    "RM-02, RM-04, RM-14 : les codes de la DRENA changent, distincts et datés ; les autres, les invitations et les rattachements non",
    inRollback(async () => {
      const { school, report } = await world()
      const schools = [await school(), await school(), await school()]
      const [first] = schools as [(typeof schools)[number]]
      const elsewhere = await create("schools", { created_at: before })
      const late = await school({ created_at: new Date(LAUNCH.getTime() + 10_000) })
      await create("school_staffs", { school_id: first.id })
      const teacher = await create("users", { role: "teacher" })
      await create("teacher_profiles", { user_id: teacher.id })
      await create("teacher_schools", { teacher_id: teacher.id, school_id: first.id, primary: true })
      const attached = async () => [await rows("school_staffs"), await rows("teacher_schools"), await rows("teacher_profiles")]
      const tokens = async () =>
        new Map((await rows("schools")).map((one) => [one.id, [one.direction_invite_token, one.team_invite_token]]))
      const [attachedBefore, tokensBefore] = [await attached(), await tokens()]

      const { id } = await report(3)
      await regenerateJob.perform({ reportId: id })

      expect(await row("import_reports", id)).toMatchObject({
        status: "completed",
        total_count: 3,
        imported_count: 3,
        skipped_count: 0,
        error_count: 0,
      })
      for (const one of schools) {
        const { school_code, school_code_rotated_at } = await schoolRow(one)
        expect(school_code).not.toBe(one.school_code)
        expect(SchoolCode.isValid(school_code)).toBe(true)
        expect(school_code_rotated_at?.getTime()).toBeGreaterThanOrEqual(LAUNCH.getTime())
      }
      const codes = (await rows("schools")).map(({ school_code }) => school_code)
      expect(new Set(codes).size).toBe(codes.length)
      for (const one of [elsewhere, late]) expect((await schoolRow(one)).school_code).toBe(one.school_code)
      expect(await attached()).toEqual(attachedBefore)
      expect(await tokens()).toEqual(tokensBefore)
    }),
  )

  it(
    "RM-03, RM-05, RM-12, RM-21 : l'ancien code est mort ; un fait par établissement, aucun code gardé ; rejoué, rien ne change",
    inRollback(async () => {
      const { school, report, imported_by_id } = await world()
      const [first, second] = [await school(), await school()]
      const { id, public_id } = await report(2)
      await regenerateJob.perform({ reportId: id })

      const repository = new SchoolRepository()
      const { school_code } = await schoolRow(first)
      expect(await repository.findBySchoolCode({ schoolCode: first.school_code })).toBeNull()
      expect(await repository.findBySchoolCode({ schoolCode: school_code })).toMatchObject({ id: first.id })
      const events = await changes()
      expect(events.map(({ subject_id }) => subject_id).sort()).toEqual([first.id, second.id].sort())
      expect(events.find(({ subject_id }) => subject_id === first.id)?.metadata).toEqual({
        change: "code_regenerated",
        public_id: first.public_id,
        report_public_id: public_id,
      })
      expect(await rows("audit_events")).toContainEqual(
        expect.objectContaining({ action: "import.run", subject_id: id, actor_id: imported_by_id }),
      )
      const stored = JSON.stringify([await row("import_reports", id), (await rows("audit_events")).map(({ metadata }) => metadata)])
      for (const one of await rows("schools")) expect(stored).not.toContain(one.school_code)

      await regenerateJob.perform({ reportId: id })
      expect((await schoolRow(first)).school_code).toBe(school_code)
      expect(await changes()).toHaveLength(2)
    }),
  )

  it(
    "le droit retiré avant le passage : le rapport échoue avec sa raison, aucun code ne change",
    inRollback(async () => {
      const { school, report, imported_by_id } = await world()
      const one = await school()
      const { id } = await report()
      await db().updateTable("users").set({ team_role: "field" }).where("id", "=", imported_by_id).execute()
      captureLogs(() => {})
      await regenerateJob.perform({ reportId: id })
      expect(await row("import_reports", id)).toMatchObject({ status: "failed", import_errors: [{ code: "forbidden" }] })
      expect((await schoolRow(one)).school_code).toBe(one.school_code)
      expect(await changes()).toEqual([])
    }),
  )

  it(
    "une panne inattendue met le rapport en échec, puis remonte à la file",
    inRollback(async () => {
      const { school, report } = await world()
      await school()
      const { id } = await report()
      vi.spyOn(SchoolRepository.prototype, "codeRegenerationBatch").mockRejectedValue(new Error("x"))
      await expect(regenerateJob.perform({ reportId: id })).rejects.toThrow("x")
      expect((await row("import_reports", id)).status).toBe("failed")
    }),
  )
})
