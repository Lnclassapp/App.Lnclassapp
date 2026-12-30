import { jsonb } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { ImportReportQuery } from "#server/infrastructure/catalog/queries/import-report-query.ts"
import { ImportReportsQuery } from "#server/infrastructure/catalog/queries/import-reports-query.ts"
import { TeamHomeQuery } from "#server/infrastructure/catalog/queries/team-home-query.ts"
import {
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  daysAgo,
  defined,
  exerciseOf,
  hoursAgo,
  lessonWide,
  linkLevelSeries,
  seedClassroomPlan,
  seedReferential,
  slugs,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const member = () => create("users", { role: "team", first_name: "Awa", last_name: "Koné" })
type Report = Parameters<typeof create<"import_reports">>[1]
const createReport = async (given: Report = {}, files: Record<string, unknown>[] = []) =>
  create("import_reports", { kind: "schools", status: "queued", imported_by_id: (await member()).id, files: jsonb(files), ...given })

describe("ImportReportsQuery", () => {
  test(
    "du plus récent au plus ancien, avec le nom du fichier et l'auteur",
    inRollback(async () => {
      const counts = { total_count: 3, imported_count: 2, skipped_count: 1 }
      const older = await createReport({ status: "completed", created_at: daysAgo(2), ...counts }, [
        { name: "ecoles.json", status: "read" },
      ])
      const newer = await createReport({ kind: "course_tree", created_at: daysAgo(1) })

      const rows = await new ImportReportsQuery().call()
      expect(rows.map(({ publicId }) => publicId)).toEqual([newer.public_id, older.public_id])
      expect(rows[0]).toMatchObject({ filename: null, fileCount: 0 })
      expect(rows[1]).toMatchObject({
        kind: "schools",
        filename: "ecoles.json",
        status: "completed",
        totalCount: 3,
        importedCount: 2,
        skippedCount: 1,
        errorCount: 0,
        importedByName: "Awa Koné",
        fileCount: 1,
      })
    }),
  )

  test(
    "filtre par type et borne le nombre de lignes",
    inRollback(async () => {
      await createReport({ status: "completed" })
      await createReport({ kind: "exercises", status: "completed" })
      await createReport({ kind: "exercises", status: "failed" })
      expect((await new ImportReportsQuery().call({ kind: "exercises" })).map(({ kind }) => kind)).toEqual(["exercises", "exercises"])
      expect(await new ImportReportsQuery().call({ limit: 1 })).toHaveLength(1)
    }),
  )
})

describe("ImportReportQuery", () => {
  const call = async (publicId: string) => defined(await new ImportReportQuery().call({ publicId }))

  test(
    "relit un rapport avec sa progression, ses détails et ses erreurs localisées",
    inRollback(async () => {
      const report = await createReport(
        {
          status: "completed",
          total_count: 3,
          imported_count: 1,
          skipped_count: 1,
          error_count: 1,
          processed_count: 3,
          details: jsonb({ classrooms: 12 }),
          import_errors: jsonb([{ path: "schools[2].type", code: "invalid_value", params: { value: "rural" } }]),
        },
        [{ name: "dabou.json", byte_size: 2, status: "read", imported: 1, skipped: 0, errors: 2 }],
      )
      expect(await call(report.public_id)).toMatchObject({
        filename: "dabou.json",
        importedByName: "Awa Koné",
        processedCount: 3,
        details: { classrooms: 12 },
        fileCount: 1,
        importErrors: [{ path: "schools[2].type", code: "invalid_value", params: { value: "rural" }, file: null }],
        files: [{ name: "dabou.json", status: "read", reason: null, imported: 1, skipped: 0, errors: 2 }],
      })
    }),
  )

  test(
    "relit le bilan de chaque fichier, le motif d'un refus et le fichier de chaque erreur (ADR-0068)",
    inRollback(async () => {
      const reason = { code: "format_mismatch", params: { expected: "lnclass.course-tree" } }
      const report = await createReport(
        {
          kind: "course_tree",
          status: "completed",
          import_errors: jsonb([{ path: "courses[0].name", code: "blank", params: {}, file: "b.json" }]),
        },
        [
          { name: "a.json", status: "read", reason: null, imported: 2, skipped: 1, errors: 0 },
          { name: "b.json", status: "rejected", reason, imported: 0, skipped: 0, errors: 0 },
        ],
      )
      const row = await call(report.public_id)
      expect(row).toMatchObject({ filename: "a.json", fileCount: 2, importErrors: [{ file: "b.json" }] })
      expect(row.files[1]).toMatchObject({ status: "rejected", reason: { ...reason, path: "$" } })
    }),
  )

  test(
    "un public_id inconnu : null",
    inRollback(async () => {
      expect(await new ImportReportQuery().call({ publicId: "inconnu" })).toBeNull()
    }),
  )
})

describe("TeamHomeQuery", () => {
  const query = new TeamHomeQuery()

  test(
    "une production vide ne compte et ne liste rien",
    inRollback(async () => {
      expect(await query.call()).toEqual({
        drenasCount: 0,
        schoolsCount: 0,
        classroomsCount: 0,
        levels: [],
        seriesCount: 0,
        materialsCount: 0,
        classroomPlanTotal: 0,
        recentCourses: [],
        recentExercises: [],
        recentImports: [],
      })
    }),
  )

  test(
    "le barème : le nombre de classes d'un lycée public (ADR-0058)",
    inRollback(async () => {
      await seedReferential()
      await seedClassroomPlan()
      expect((await query.call()).classroomPlanTotal).toBe(77)
    }),
  )

  test(
    "les compteurs : DRENA, établissements, classes actives de l'année, séries, matières",
    inRollback(async () => {
      const drena = await create("drenas")
      const school = await create("schools", { drena_id: drena.id, status: "inactive" })
      await create("schools", { drena_id: drena.id })
      await create("drenas")
      const level_id = (await createLevel()).id
      for (const given of [{}, {}, { status: "archived" }, { school_year: "2020-2021" }])
        await createClassroom({ school_id: school.id, level_id, ...given })
      for (let index = 0; index < 2; index++) await createSeries()
      for (let index = 0; index < 3; index++) await createMaterial()
      expect(await query.call()).toMatchObject({ drenasCount: 2, schoolsCount: 2, classroomsCount: 2, seriesCount: 2, materialsCount: 3 })
    }),
  )

  test(
    "l'année scolaire des classes comptées suit le jour donné",
    inRollback(async () => {
      await createClassroom({ school_year: "2026-2027" })
      expect((await query.call({ today: "2027-08-15" })).classroomsCount).toBe(1)
      expect((await query.call({ today: "2027-09-01" })).classroomsCount).toBe(0)
    }),
  )

  test(
    "les niveaux par position, chacun avec ses séries par nom",
    inRollback(async () => {
      const tle = await createLevel("Tle", 7)
      await createLevel("6ème", 1)
      for (const name of ["D", "A1"]) await linkLevelSeries(tle, await createSeries(name))
      expect((await query.call()).levels).toEqual([
        { slug: "6eme", name: "6ème", seriesNames: [] },
        { slug: "tle", name: "Tle", seriesNames: ["A1", "D"] },
      ])
    }),
  )

  test(
    "les cinq derniers cours modifiés, tout statut ; à égalité, le dernier créé d'abord",
    inRollback(async () => {
      const material = await createMaterial("SVT")
      const level = await createLevel("Tle")
      const courses = []
      for (const [index, status] of ["draft", "published", "archived", "draft", "published", "draft"].entries()) {
        courses.push(await createCourse({ level, material, status, name: `Cours ${index}`, updated_at: daysAgo(index) }))
      }
      const recent = await query.recentCourses()
      expect(slugs(recent)).toEqual(slugs(courses.slice(0, 5)))
      expect(recent[0]).toEqual({
        slug: "cours-0",
        name: "Cours 0",
        status: "draft",
        levelName: "Tle",
        materialName: "SVT",
        materialCategory: "science",
        updatedAt: daysAgo(0),
      })

      const twins = []
      for (let index = 0; index < 4; index++) twins.unshift(await createCourse({ level, material, updated_at: daysAgo(0) }))
      expect(slugs(await query.recentCourses())).toEqual([...slugs(twins), "cours-0"])
    }),
  )

  test(
    "les cinq derniers exercices modifiés, avec leur notion ; de toute la leçon, le nom de la leçon",
    inRollback(async () => {
      const course = await createCourse({ name: "Thalès" })
      const essential = await createEssential(course, { name: "La méiose" })
      const exercises = []
      for (let index = 0; index < 6; index++) {
        exercises.push(
          await exerciseOf(essential, { questions: 0, status: index % 2 ? "published" : "draft", updated_at: hoursAgo(index + 1) }),
        )
      }
      const recent = await query.recentExercises()
      expect(recent.map(({ publicId }) => publicId)).toEqual(exercises.slice(0, 5).map((exercise) => exercise.public_id))
      expect(recent.map(({ status }) => status)).toEqual(["draft", "published", "draft", "published", "draft"])
      expect(recent[0]).toMatchObject({ title: exercises[0]?.title, essentialName: "La méiose" })

      await lessonWide(course, { title: "Bilan", questions: 0, updated_at: hoursAgo(0) })
      expect((await query.recentExercises())[0]).toMatchObject({ title: "Bilan", essentialName: "Thalès" })
    }),
  )

  test(
    "les cinq derniers imports modifiés, tout statut et type, avec le nom du fichier s'il est attaché",
    inRollback(async () => {
      const reports = [
        ["queued", "schools"],
        ["completed", "schools"],
        ["rejected", "exercises"],
        ["failed", "exercises"],
        ["importing", "course_tree"],
        ["validating", "drenas"],
      ] as const
      for (const [index, [status, kind]] of reports.entries()) {
        await createReport({ status, kind, updated_at: hoursAgo(index) }, index === 0 ? [{ name: "etablissements.json" }] : [])
      }
      const recent = await query.recentImports()
      expect(recent.map(({ status }) => status)).toEqual(["queued", "completed", "rejected", "failed", "importing"])
      expect(recent[0]).toMatchObject({ kind: "schools", filename: "etablissements.json" })
      expect(recent[1]?.filename).toBeNull()
      await exerciseOf(await createEssential(await createCourse()), { questions: 0 })
      const [recentCourses, recentExercises] = [await query.recentCourses(), await query.recentExercises()]
      expect([recentCourses.length, recentExercises.length]).toEqual([1, 1])
      expect(await query.call()).toMatchObject({ recentCourses, recentExercises, recentImports: recent })
    }),
  )
})
