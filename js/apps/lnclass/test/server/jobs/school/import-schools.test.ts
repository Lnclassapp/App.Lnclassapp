import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Upload } from "@lnclass/domain/catalog/dtos/import-upload-input"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { sql } from "kysely"
import { expect, it } from "vitest"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { IMPORT_JOBS } from "#server/infrastructure/catalog/repositories/import-queue.ts"
import job from "#server/jobs/school/import-schools.job.ts"
import { seedClassroomPlan } from "../../../catalog/queries/support.ts"
import { FIXTURES, importReport, row, seedReferential, testDatabase, testStorage } from "../../../catalog/repositories/support.ts"

testDatabase()
testStorage()

/** Le plan des établissements privés, que le plan de base des tests (public seul) ne sème pas. */
const seedPrivatePlan = () =>
  sql`INSERT INTO classroom_plan_entries (school_type, level_id, series_id, count, created_at, updated_at)
    SELECT 'private', levels.id, series.id, plan.count, now(), now()
      FROM (VALUES ('6eme', NULL, 2), ('5eme', NULL, 2), ('4eme', NULL, 4), ('3eme', NULL, 4), ('2nde', 'a', 3), ('2nde', 'c', 3),
                   ('1ere', 'a1', 3), ('1ere', 'a2', 3), ('1ere', 'c', 3), ('1ere', 'd', 3),
                   ('tle', 'c', 1), ('tle', 'd', 3), ('tle', 'a1', 2), ('tle', 'a2', 2)) plan(level, series, count)
      JOIN levels ON levels.slug = plan.level LEFT JOIN series ON series.slug = plan.series`.execute(db())

it("est la tâche du genre « schools », une seule à la fois ; son verrou tombe avec la limite d'un rapport", () => {
  expect(job).toMatchObject({ name: "school/import_schools", exclusive: true, expireInSeconds: StartImport.STALE_AFTER })
  expect(IMPORT_JOBS.schools).toBe(job.name)
})

it(
  "importe l'exemple hérité : dix établissements de leur DRENA et leurs classes du plan",
  inRollback(async () => {
    await seedReferential()
    await seedClassroomPlan()
    await seedPrivatePlan()
    const drena = await create("drenas", { name: "Abidjan 2", slug: "drena-abidjan-2" })
    const author = await create("users", { role: "team", team_role: "admin" })
    const { id } = await importReport({ kind: "schools", imported_by_id: author.id })
    const content = await readFile(join(FIXTURES, "imports/schools_legacy_sample.json"))
    await new ImportFileStore().attach({ reportId: id, files: [new Upload({ content, filename: "schools.json" })] })

    await job.perform({ reportId: id })

    const report = await row("import_reports", id)
    expect(report).toMatchObject({ status: "completed", total_count: 10, imported_count: 10, skipped_count: 0, error_count: 0 })
    const classrooms = await db().selectFrom("classrooms").select("id").execute()
    // Quatre établissements publics ou mixtes de 77 classes, six privés de 38.
    expect(classrooms).toHaveLength(4 * 77 + 6 * 38)
    expect(report.details).toMatchObject({ classrooms_created: 4 * 77 + 6 * 38 })
    const schools = await db().selectFrom("schools").selectAll().execute()
    expect(schools.map(({ drena_id }) => drena_id)).toEqual(Array(10).fill(drena.id))
    const named = (name: string) => schools.find((school) => school.name === name)
    const expected = { sigle: "CNDA", school_type: "private", cycle: "both", status: "active" }
    expect(named("Collège Notre Dame d'Afrique")).toMatchObject(expected)
    expect(named("Groupe Scolaire Les Lauréades")).toMatchObject({ school_type: "mixed" })
  }),
)
