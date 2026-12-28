import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Upload } from "@lnclass/domain/catalog/dtos/import-upload-input"
import { StartImport } from "@lnclass/domain/catalog/use-cases/start-import"
import { afterEach, describe, expect, it } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import { ImportFileStore } from "#server/infrastructure/catalog/repositories/import-file-store.ts"
import { IMPORT_JOBS } from "#server/infrastructure/catalog/repositories/import-queue.ts"
import { ImportSchemaValidator } from "#server/infrastructure/catalog/repositories/import-schema-validator.ts"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import courseTreeJob, { courseTreeAdapter } from "#server/jobs/catalog/import-course-tree.job.ts"
import { importJob } from "#server/jobs/shared/import.ts"
import purgeJob from "#server/jobs/shared/purge-unattached-blobs.job.ts"
import { FakeImporter } from "../../../../../packages/domain/test/catalog/fakes.ts"
import { courseTree, lesson } from "../../../../../packages/domain/test/catalog/lesson-documents.ts"
import {
  contentAuthor,
  FIXTURES,
  importReport,
  row,
  rows,
  seedReferential,
  testDatabase,
  testStorage,
} from "../../catalog/repositories/support.ts"

testDatabase()
testStorage()
afterEach(() => captureLogs(null))

const queued = async (document: unknown, filename: string, given: Record<string, unknown> = {}): Promise<number> => {
  const author = await create("users", { role: "team", team_role: "admin" })
  const { id } = await importReport({ imported_by_id: author.id, ...given })
  const content = new TextEncoder().encode(JSON.stringify(document))
  await new ImportFileStore().attach({ reportId: id, files: [new Upload({ content, filename })] })
  return id
}

describe("la tâche commune des imports", () => {
  /** Le type « schools » avec le schéma de test, qui s'appelle « fake ». */
  const validator = new ImportSchemaValidator({ root: join(FIXTURES, "import_schemas") })
  const fakeJob = (existing: readonly string[] = []) =>
    importJob({
      name: "school/fake",
      adapter: () => new FakeImporter({ existing }),
      schema: () => ({ validate: ({ version, document }) => validator.validate({ format: "fake", version, document }) }),
    })
  const schools = (names: readonly unknown[]) => ({
    format: "lnclass.schools",
    version: 1,
    drena: "drena-abidjan-2",
    schools: names.map((name) => ({ name })),
  })

  it(
    "un fichier mêlé finit completed : comptes exacts, erreurs à leur chemin, import.run au journal",
    inRollback(async () => {
      const names = Array.from({ length: 10 }, (_, index) => `Lycée Moderne ${index === 5 ? 1 : index}`)
      names[3] = names[7] = ""
      const id = await queued(schools(names), "ecoles.json")
      await fakeJob(["Lycée Moderne 9"]).perform({ reportId: id })

      const report = await row("import_reports", id)
      expect(report).toMatchObject({ status: "completed", total_count: 10, imported_count: 6, skipped_count: 2, error_count: 2 })
      expect(report.import_errors).toMatchObject([{ path: "schools[3].name" }, { path: "schools[7].name" }])
      expect(report.details).toEqual({ classrooms: 12 })
      expect((await rows("audit_events")).filter(({ action }) => action === "import.run")).toHaveLength(1)
    }),
  )

  it(
    "un élément refusé par le schéma est noté à son chemin JSON",
    inRollback(async () => {
      const id = await queued(schools(["Lycée 1", 42]), "ecoles.json")
      await fakeJob().perform({ reportId: id })
      expect(await row("import_reports", id)).toMatchObject({
        imported_count: 1,
        error_count: 1,
        import_errors: [{ path: "schools[1].name", code: "schema", params: { keyword: "string" } }],
      })
    }),
  )

  it(
    "un rapport déjà pris laisse au journal son id et le motif, rien d'autre (B-043)",
    inRollback(async () => {
      const lines: Record<string, unknown>[] = []
      captureLogs((line) => lines.push(JSON.parse(line)))
      const { id } = await importReport({ status: "completed", finished_at: new Date() })
      await fakeJob().perform({ reportId: id })
      expect(lines).toEqual([
        { at: expect.any(String), level: "warn", event: "use_case_failed", job: "school/fake", reportId: id, reason: "conflict" },
      ])
    }),
  )

  it("un seul import d'un type à la fois ; le verrou tombe avec la limite d'un rapport sans signe de vie (B-006)", () => {
    expect(fakeJob()).toMatchObject({ exclusive: true, expireInSeconds: StartImport.STALE_AFTER })
  })
})

describe("l'import des fiches de cours", () => {
  const run = async (document: unknown) => {
    await seedReferential()
    const author = await contentAuthor()
    const id = await queued(document, "maths_3eme.json", { kind: "course_tree", imported_by_id: author.id })
    await courseTreeJob.perform({ reportId: id })
    return { author, report: await row("import_reports", id) }
  }

  it(
    "une fiche v3 est écrite entière, en brouillon, et le rapport est completed",
    inRollback(async () => {
      const { author, report } = await run(courseTree([lesson()]))
      expect(report).toMatchObject({ status: "completed", total_count: 1, imported_count: 1, skipped_count: 0, error_count: 0 })
      expect(report.details).toEqual({ essentials_created: 2, exercises_created: 6, questions_created: 30, answers_created: 60 })
      const course = await db()
        .selectFrom("courses")
        .innerJoin("levels", "levels.id", "courses.level_id")
        .innerJoin("materials", "materials.id", "courses.material_id")
        .where("courses.name", "=", "Racines carrées")
        .select(["courses.id", "levels.slug as level", "materials.slug as material", "status", "author_id", "sheet_theme"])
        .executeTakeFirstOrThrow()
      expect(course).toMatchObject({ level: "3eme", material: "mathematiques", status: "draft", author_id: author.id, sheet_theme: "blue" })
      const essentials = await db().selectFrom("essentials").orderBy("position").select(["course_id", "name", "status"]).execute()
      expect(essentials).toEqual([
        { course_id: course.id, name: "Simplifier une racine carrée", status: "draft" },
        { course_id: course.id, name: "Calculer avec des racines", status: "draft" },
      ])
    }),
  )

  it(
    "l'extrait réel de l'ancienne application (format 1) est refusé en entier",
    inRollback(async () => {
      const sample = JSON.parse(await readFile(join(FIXTURES, "imports/course_tree_tle_d_sample.json"), "utf8"))
      const { report } = await run(sample)
      expect(report).toMatchObject({ status: "rejected", import_errors: [{ path: "version", code: "format_retired" }] })
      expect(await rows("courses")).toEqual([])
    }),
  )

  it("ADR-0123 : elle ne remplace jamais une fiche publiée, et porte le nom que la file attend", () => {
    expect(courseTreeAdapter().replaceMode).toBe("draft")
    expect(courseTreeJob.name).toBe(IMPORT_JOBS.course_tree)
  })
})

it(
  "les fichiers jamais rattachés sont supprimés après 48 heures, et seulement eux",
  inRollback(async () => {
    const blob = async (hours: number, filename: string) => {
      await fileStore.createAndUpload({ data: new TextEncoder().encode("x"), filename, contentType: "text/plain" })
      await db()
        .updateTable("active_storage_blobs")
        .set({ created_at: new Date(Date.now() - hours * 3_600_000) })
        .where("filename", "=", filename)
        .execute()
    }
    await blob(49, "perdu.txt")
    await blob(47, "recent.txt")
    const user = await create("users", {})
    await fileStore.attach({
      recordType: "Orm::User",
      recordId: user.id,
      name: "photo",
      data: new TextEncoder().encode("y"),
      filename: "garde.txt",
      contentType: "text/plain",
    })
    await db()
      .updateTable("active_storage_blobs")
      .set({ created_at: new Date(0) })
      .where("filename", "=", "garde.txt")
      .execute()

    await purgeJob.perform({})
    expect((await rows("active_storage_blobs")).map(({ filename }) => filename).toSorted()).toEqual(["garde.txt", "recent.txt"])
    expect(purgeJob.cron).toBe("0 3 * * *")
  }),
)
