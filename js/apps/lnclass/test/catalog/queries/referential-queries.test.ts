import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { CourseLevelQuery } from "#server/infrastructure/catalog/queries/course-level-query.ts"
import { CourseMaterialQuery } from "#server/infrastructure/catalog/queries/course-material-query.ts"
import { LevelsQuery } from "#server/infrastructure/catalog/queries/levels-query.ts"
import { MaterialsQuery } from "#server/infrastructure/catalog/queries/materials-query.ts"
import { ReferentialOptionsQuery } from "#server/infrastructure/catalog/queries/referential-options-query.ts"
import { SeriesQuery } from "#server/infrastructure/catalog/queries/series-query.ts"
import {
  countQueries,
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  createSession,
  createStudent,
  createTeacher,
  defined,
  exerciseOf,
  fetch,
  joinSchool,
  lessonWide,
  linkLevelSeries,
  seedReferential,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

describe("MaterialsQuery", () => {
  test(
    "les matières par nom, avec leur catégorie, leurs cours et leurs enseignants",
    inRollback(async () => {
      const svt = await createMaterial("SVT", { shortname: "SVT" })
      const french = await createMaterial("Français", { shortname: "Fr", category: "literature" })
      await createMaterial("Anglais", { shortname: "Ang", category: "other" })
      for (let index = 0; index < 2; index++) await createCourse({ material: svt })
      const school = await create("schools")
      await createTeacher(school, { materials: [svt] })
      await createTeacher(school, { materials: [french] })

      expect(await new MaterialsQuery().call()).toEqual([
        { slug: "anglais", name: "Anglais", shortname: "Ang", category: "other", coursesCount: 0, teachersCount: 0 },
        { slug: "francais", name: "Français", shortname: "Fr", category: "literature", coursesCount: 0, teachersCount: 1 },
        { slug: "svt", name: "SVT", shortname: "SVT", category: "science", coursesCount: 2, teachersCount: 1 },
      ])
    }),
  )

  test(
    "un enseignant de deux matières compte dans chacune, une seule fois ; retiré de partout, il ne compte plus",
    inRollback(async () => {
      const pc = await createMaterial("Physique-Chimie")
      const svt = await createMaterial("SVT")
      const both = await createTeacher(await create("schools"), { materials: [pc, svt] })
      await joinSchool(both, await create("schools"), [svt])
      await create("users", { role: "teacher" })

      expect((await new MaterialsQuery().call()).map(({ slug, teachersCount }) => [slug, teachersCount])).toEqual([
        ["physique-chimie", 1],
        ["svt", 1],
      ])
    }),
  )

  test(
    "aucune matière : liste vide ; find : une matière par son slug, ou null",
    inRollback(async () => {
      expect(await new MaterialsQuery().call()).toEqual([])
      await createMaterial("Philosophie", { shortname: "Philo", category: "literature" })
      expect(await new MaterialsQuery().find({ slug: "philosophie" })).toMatchObject({
        name: "Philosophie",
        shortname: "Philo",
        category: "literature",
      })
      expect(await new MaterialsQuery().find({ slug: "latin" })).toBeNull()
    }),
  )
})

describe("LevelsQuery", () => {
  test(
    "les niveaux par position, avec leurs séries par nom, leurs classes et leurs cours",
    inRollback(async () => {
      expect(await new LevelsQuery().call()).toEqual([])
      const tle = await createLevel("Tle", 7)
      const sixth = await createLevel("6ème", 1, "first")
      for (const name of ["D", "C"]) await linkLevelSeries(tle, await createSeries(name))
      for (let index = 0; index < 2; index++) await createClassroom({ level_id: tle.id })
      await createCourse({ level: tle })
      await createCourse({ level: sixth })

      const [first, last] = await new LevelsQuery().call()
      expect(first).toEqual({
        slug: "6eme",
        name: "6ème",
        position: 1,
        cycle: "first",
        seriesNames: [],
        classroomsCount: 0,
        coursesCount: 1,
        generatesClassrooms: false,
      })
      expect(last).toEqual({
        slug: "tle",
        name: "Tle",
        position: 7,
        cycle: "second",
        seriesNames: ["C", "D"],
        classroomsCount: 2,
        coursesCount: 1,
        generatesClassrooms: false,
      })
      expect(await new LevelsQuery().find({ slug: "tle" })).toEqual(last)
      expect(await new LevelsQuery().find({ slug: "inconnu" })).toBeNull()
    }),
  )

  test(
    "un niveau sans aucun nombre positif au barème est signalé hors barème (ADR-0058)",
    inRollback(async () => {
      const levels = [
        await createLevel("6ème", 1),
        await createLevel("5ème", 2),
        await createLevel("Tle", 7),
        await createLevel("1ère", 6),
      ] as const
      await createLevel("Sixième", 3)
      const [sixth, zero, tle, unlinked] = levels
      const d = await createSeries("D")
      await linkLevelSeries(tle, d)
      const entry = (level: { id: number }, count: number, series_id: number | null = null) =>
        create("classroom_plan_entries", { school_type: "private", level_id: level.id, series_id, count })
      await entry(sixth, 2)
      await entry(zero, 0)
      await entry(tle, 3, d.id)
      await entry(unlinked, 3, d.id)

      const generates = (await new LevelsQuery().call()).map(({ slug, generatesClassrooms }) => [slug, generatesClassrooms])
      expect(Object.fromEntries(generates)).toEqual({ "6eme": true, "5eme": false, sixieme: false, "1ere": false, tle: true })
    }),
  )

  test(
    "une seule requête par table, quel que soit le nombre de niveaux",
    inRollback(async () => {
      for (let index = 1; index <= 3; index++) await linkLevelSeries(await createLevel(undefined, index), await createSeries())
      expect(await countQueries(() => new LevelsQuery().call())).toBe(5)
    }),
  )
})

describe("SeriesQuery", () => {
  const withSeries = (check: () => Promise<void>) =>
    inRollback(async () => {
      const second = await createLevel("2nde", 5)
      const tle = await createLevel("Tle", 7)
      const first = await createLevel("1ère", 6)
      await createLevel("6ème", 1, "first")
      const [d, , c] = [await createSeries("D"), await createSeries("A"), await createSeries("C")]
      for (const level of [tle, first]) await linkLevelSeries(level, d)
      await linkLevelSeries(second, c)
      for (let index = 0; index < 2; index++) await createClassroom({ level_id: tle.id, series_id: d.id })
      await createCourse({ level: first, series: d })
      await createClassroom({ level_id: second.id })
      await check()
    })

  test(
    "une ligne par série, par nom : niveaux liés par position, classes et cours qui la portent",
    withSeries(async () => {
      expect(await new SeriesQuery().call()).toEqual([
        { slug: "a", name: "A", levelNames: [], classroomsCount: 0, coursesCount: 0 },
        { slug: "c", name: "C", levelNames: ["2nde"], classroomsCount: 0, coursesCount: 0 },
        { slug: "d", name: "D", levelNames: ["1ère", "Tle"], classroomsCount: 2, coursesCount: 1 },
      ])
      expect(await new SeriesQuery().find({ slug: "c" })).toMatchObject({ slug: "c", levelNames: ["2nde"] })
      expect(await new SeriesQuery().find({ slug: "inconnue" })).toBeNull()
    }),
  )

  test(
    "la matrice : niveaux du second cycle par position, séries par nom ; chaque case dit si le couple est lié et utilisé",
    withSeries(async () => {
      const matrix = await new SeriesQuery().matrix()
      const at = (row: number, column: number) => matrix.cell(defined(matrix.levels[row]), defined(matrix.series[column]))

      expect(matrix.levels.map(({ name }) => name)).toEqual(["2nde", "1ère", "Tle"])
      expect(matrix.series.map(({ slug }) => slug)).toEqual(["a", "c", "d"])
      expect(at(2, 2)).toEqual({ levelSlug: "tle", levelName: "Tle", seriesSlug: "d", seriesName: "D", linked: true, used: true })
      expect(at(1, 2)).toMatchObject({ linked: true, used: true })
      expect(at(0, 1)).toMatchObject({ linked: true, used: false })
      expect(at(0, 0)).toMatchObject({ linked: false, used: false })
    }),
  )

  test(
    "cell : une seule case par les slugs, tout cycle ; null si le niveau ou la série n'existe pas",
    withSeries(async () => {
      const cell = (levelSlug: string, seriesSlug: string) => new SeriesQuery().cell({ levelSlug, seriesSlug })
      expect(await cell("2nde", "c")).toEqual({
        levelSlug: "2nde",
        levelName: "2nde",
        seriesSlug: "c",
        seriesName: "C",
        linked: true,
        used: false,
      })
      expect(await cell("6eme", "d")).toMatchObject({ levelName: "6ème", linked: false })
      expect(await cell("tle", "a")).toMatchObject({ linked: false })
      expect(await cell("inconnu", "c")).toBeNull()
      expect(await cell("tle", "inconnue")).toBeNull()
    }),
  )
})

test(
  "ReferentialOptionsQuery : niveaux par position, séries par niveau triées par nom, matières par nom",
  inRollback(async () => {
    const { levels } = await seedReferential()
    const tle = fetch(levels, "tle")
    const row = await new ReferentialOptionsQuery().call()

    expect(row.levels.map(({ name }) => name)).toEqual(["6ème", "5ème", "4ème", "3ème", "2nde", "1ère", "Tle"])
    expect(row.levels.at(-1)).toEqual({ id: tle.id, slug: "tle", name: "Tle", cycle: "second" })
    expect(row.seriesByLevel.get(tle.id)?.map(({ name }) => name)).toEqual(["A1", "A2", "C", "D"])
    expect(row.seriesByLevel.has(fetch(levels, "6eme").id)).toBe(false)
    expect(row.materials.map(({ name, category }) => [name, category])).toEqual([
      ["Français", "literature"],
      ["Histoire-Géographie", "literature"],
      ["Mathématiques", "science"],
      ["Philosophie", "literature"],
      ["Physique-Chimie", "science"],
      ["SVT", "science"],
    ])
  }),
)

test(
  "CourseLevelQuery : le niveau et la série, depuis le cours, un exercice (même de toute la leçon) ou une session",
  inRollback(async () => {
    const course = await createCourse({ series: await createSeries() })
    const expected = { levelId: course.level_id, seriesId: course.series_id }
    const query = new CourseLevelQuery()
    const student = await createStudent()

    expect(await query.call({ courseSlug: course.slug })).toEqual(expected)
    expect(await query.call({ courseId: course.id })).toEqual(expected)
    for (const exercise of [await exerciseOf(await createEssential(course)), await lessonWide(course)]) {
      expect(await query.call({ exercisePublicId: exercise.public_id })).toEqual(expected)
      expect(await query.call({ exerciseId: exercise.id })).toEqual(expected)
      expect(await query.call({ sessionPublicId: (await createSession(student, exercise)).public_id })).toEqual(expected)
    }
    for (const unknown of [{ courseSlug: "inconnu" }, { exercisePublicId: "inconnu" }, { exerciseId: 0 }, { sessionPublicId: "inconnu" }]) {
      expect(await query.call(unknown)).toBeNull()
    }
  }),
)

test(
  "CourseMaterialQuery : le slug de la matière, par le slug ou l'id du cours ; inconnu : null",
  inRollback(async () => {
    const course = await createCourse({ material: await createMaterial("SVT") })
    expect(await new CourseMaterialQuery().call({ courseSlug: course.slug })).toBe("svt")
    expect(await new CourseMaterialQuery().call({ courseId: course.id })).toBe("svt")
    expect(await new CourseMaterialQuery().call({ courseSlug: "inconnu" })).toBeNull()
  }),
)
