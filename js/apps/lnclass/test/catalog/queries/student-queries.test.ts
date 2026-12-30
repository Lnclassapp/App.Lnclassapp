import { db } from "@lnclass/db"
import { inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { NextExerciseQuery } from "#server/infrastructure/catalog/queries/next-exercise-query.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"
import { StudentRevisionSheetsQuery } from "#server/infrastructure/catalog/queries/student-revision-sheets-query.ts"
import {
  audienceOf,
  countQueries,
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  createSession,
  createStudent,
  daysAgo,
  exerciseOf,
  hoursAgo,
  joinClassroom,
  lastSchoolYear,
  lessonWide,
  slugs,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const byLevel = (pairs: readonly (readonly [number, number | null])[]) => pairs.toSorted(([a], [b]) => a - b)

describe("StudentAudienceQuery", () => {
  const pairs = async (studentId: number) => byLevel((await new StudentAudienceQuery().call({ studentId })).pairs)

  test(
    "les classes actives de l'année où l'élève est encore ; ni quittée, ni archivée, ni d'une autre année",
    inRollback(async () => {
      const tle = await createLevel("Tle")
      const seconde = await createLevel("2nde")
      const d = await createSeries("D")
      const student = await createStudent()
      await joinClassroom(await createClassroom({ level_id: tle.id, series_id: d.id }), student, { primary: true })
      await joinClassroom(await createClassroom({ level_id: seconde.id }), student)
      await joinClassroom(await createClassroom({ level_id: seconde.id }), student)
      await joinClassroom(await createClassroom({ status: "archived" }), student)
      await joinClassroom(await createClassroom({ school_year: lastSchoolYear }), student)
      await joinClassroom(await createClassroom(), student, { joined_at: daysAgo(2), left_at: daysAgo(1) })

      expect(await pairs(student.id)).toEqual(
        byLevel([
          [seconde.id, null],
          [tle.id, d.id],
        ]),
      )
      expect((await new StudentAudienceQuery().call({ studentId: (await createStudent()).id })).isEmpty).toBe(true)
    }),
  )

  test(
    "sans classe active de l'année, le niveau de sa dernière classe principale",
    inRollback(async () => {
      const tle = await createLevel("Tle")
      const d = await createSeries("D")
      const student = await createStudent()
      await joinClassroom(await createClassroom({ status: "archived" }), student, {
        primary: true,
        joined_at: daysAgo(365),
        left_at: daysAgo(180),
      })
      const last = await createClassroom({ level_id: tle.id, series_id: d.id, school_year: lastSchoolYear })
      await joinClassroom(last, student, { primary: true, joined_at: daysAgo(150), left_at: daysAgo(1) })
      await joinClassroom(await createClassroom(), student, { joined_at: hoursAgo(2), left_at: hoursAgo(1) })
      expect(await pairs(student.id)).toEqual([[tle.id, d.id]])

      // Encore ouverte, mais d'une année passée : elle passe avant toute classe quittée.
      await db().updateTable("classroom_students").set({ left_at: null }).where("classroom_id", "=", last.id).execute()
      await joinClassroom(await createClassroom({ school_year: lastSchoolYear }), student, { primary: true, left_at: hoursAgo(1) })
      expect(await pairs(student.id)).toEqual([[tle.id, d.id]])
    }),
  )
})

describe("NextExerciseQuery", () => {
  type Context = Awaited<ReturnType<typeof setup>>
  type Session = NonNullable<Parameters<typeof createSession>[2]>
  const setup = async () => {
    const level = await createLevel()
    const material = await createMaterial("Mathématiques")
    const lesson2 = await createCourse({ level, material, name: "Les angles", subtitle: "Leçon 2" })
    const lesson10 = await createCourse({ level, material, name: "Les vecteurs", subtitle: "Leçon 10" })
    // Créés dans le désordre : l'ordre vient du numéro de leçon puis de la position, pas de l'insertion.
    const a10 = await lessonWide(lesson10, { title: "A10", questions: 0 })
    const a2 = await lessonWide(lesson2, { title: "A2", questions: 0 })
    const b2 = await lessonWide(lesson2, { title: "B2", questions: 0 })
    const student = await createStudent()
    const audience = audienceOf([level.id, null])
    const input = { studentId: student.id, audience }
    return {
      level,
      material,
      lesson2,
      lesson10,
      a2,
      b2,
      a10,
      student,
      audience,
      next: () => new NextExerciseQuery().call({ ...input, material: material.slug }),
      nextOf: (courseSlug: string) => new NextExerciseQuery().call({ ...input, courseSlug }),
      session: (exercise: { id: number }, given: Session = {}) => createSession(student, exercise, given),
      finish: (exercise: { id: number }, completed_at: Date | null = new Date()) =>
        createSession(student, exercise, { status: "completed", completed_at }),
    }
  }
  const withLessons = (check: (context: Context) => Promise<void>) => inRollback(async () => check(await setup()))

  test(
    "CA-1 : sans activité, le premier exercice du programme (leçon 2 avant leçon 10), à commencer",
    withLessons(async ({ a2, next }) => {
      expect(await next()).toEqual({
        kind: "start",
        exercisePublicId: a2.public_id,
        title: "A2",
        lessonName: "Les angles",
        sessionPublicId: null,
        resumeNumber: null,
      })
    }),
  )

  test(
    "CA-2 : la session en cours la plus récente se reprend à la question suivante, où qu'elle soit au programme",
    withLessons(async (context) => {
      const { a10, b2, next, session } = context
      await session(a10, { started_at: daysAgo(3), answered_count: 1 })
      const recent = await session(b2, { started_at: daysAgo(2), answered_count: 1 })
      expect(await next()).toMatchObject({
        kind: "resume",
        exercisePublicId: b2.public_id,
        sessionPublicId: recent.public_id,
        resumeNumber: 2,
      })

      await db()
        .updateTable("exercise_sessions")
        .set({ started_at: hoursAgo(1), answered_count: 3 })
        .where("exercise_id", "=", a10.id)
        .execute()
      expect(await next()).toMatchObject({ exercisePublicId: a10.public_id, resumeNumber: 4 })
    }),
  )

  test(
    "CA-3 : après le dernier terminé, le premier non terminé qui le suit ; sinon le premier non terminé",
    withLessons(async (context) => {
      const { a2, b2, a10, next, finish } = context
      await finish(b2, daysAgo(2))
      expect((await next())?.exercisePublicId).toBe(a10.public_id)
      await finish(a10, daysAgo(1))
      expect(await next()).toMatchObject({ kind: "start", exercisePublicId: a2.public_id })
      await finish(a2)
      expect(await next()).toBeNull()
    }),
  )

  test(
    "CA-3 : le dernier terminé est le plus récent, pas le plus avancé dans le programme",
    withLessons(async ({ lesson10, a2, b2, next, finish }) => {
      await finish(await lessonWide(lesson10, { title: "C10", questions: 0 }), daysAgo(2))
      await finish(a2, daysAgo(1))
      expect((await next())?.exercisePublicId).toBe(b2.public_id)
    }),
  )

  test(
    "ni la session d'un autre élève, ni une session abandonnée ne changent la proposition",
    withLessons(async ({ a2, next, session }) => {
      await createSession(await createStudent(), a2, { answered_count: 1 })
      await session(a2, { status: "abandoned" })
      expect(await next()).toMatchObject({ kind: "start", exercisePublicId: a2.public_id, sessionPublicId: null })
    }),
  )

  test(
    "une session terminée sans date garde son exercice terminé et n'est pas le dernier",
    withLessons(async ({ a2, b2, a10, next, finish }) => {
      await finish(a2, null)
      await finish(b2, daysAgo(1))
      expect((await next())?.exercisePublicId).toBe(a10.public_id)
    }),
  )

  test(
    "CA-4 : aucun candidat, aucune carte, une seule requête ; deux au plus sinon",
    withLessons(async ({ student, audience, material, next }) => {
      const { slug } = await createMaterial("Philosophie")
      const nothing = () => new NextExerciseQuery().call({ studentId: student.id, audience, material: slug })
      expect(await nothing()).toBeNull()
      expect(await countQueries(nothing)).toBe(1)
      expect(await countQueries(next)).toBe(2)
      expect(await new NextExerciseQuery().call({ studentId: student.id, audience: audienceOf(), material: material.slug })).toBeNull()
    }),
  )

  test(
    "CA-5 : courseSlug limite à la leçon",
    withLessons(async ({ a10, lesson10, nextOf }) => {
      expect((await nextOf(lesson10.slug))?.exercisePublicId).toBe(a10.public_id)
      expect(await nextOf("inconnue")).toBeNull()
    }),
  )

  test(
    "l'ordre suit la position de la notion avant celle de l'exercice, puis les exercices de toute la leçon",
    withLessons(async (context) => {
      const { lesson2, nextOf, finish } = context
      const late = await createEssential(lesson2, { position: 9 })
      const early = await createEssential(lesson2, { position: 1 })
      await exerciseOf(late, { title: "Tardif", position: 80, questions: 0 })
      const first = await exerciseOf(early, { title: "Précoce", position: 99, questions: 0 })
      expect((await nextOf(lesson2.slug))?.title).toBe("Précoce")
      await finish(first)
      expect((await nextOf(lesson2.slug))?.title).toBe("Tardif")
    }),
  )

  test(
    "CA-6 : brouillon, archivé, notion ou leçon non publiée, autre niveau : jamais proposés",
    withLessons(async (context) => {
      const { level, material, lesson2, a2, b2, a10, next, finish } = context
      for (const exercise of [a2, b2, a10]) await finish(exercise)
      await lessonWide(lesson2, { status: "draft", questions: 0 })
      await lessonWide(lesson2, { status: "archived", questions: 0 })
      await lessonWide(lesson2, { archived_at: new Date(), questions: 0 })
      await exerciseOf(await createEssential(lesson2, { status: "draft" }), { questions: 0 })
      await lessonWide(await createCourse({ level, material, status: "draft", subtitle: "Leçon 1" }), { questions: 0 })
      await lessonWide(await createCourse({ material, subtitle: "Leçon 1" }), { questions: 0 })
      expect(await next()).toBeNull()

      await exerciseOf(await createEssential(lesson2), { title: "Notion publiée", position: 50, questions: 0 })
      expect((await next())?.title).toBe("Notion publiée")
    }),
  )
})

describe("StudentRevisionSheetsQuery", () => {
  const call = (audience: ReturnType<typeof audienceOf>, page: string | null = null) =>
    new StudentRevisionSheetsQuery().call({ audience, page })

  test(
    "les leçons publiées de l'audience qui ont une notion publiée avec une fiche, dans l'ordre du programme",
    inRollback(async () => {
      const [level, series] = [await createLevel("Tle"), await createSeries("D")]
      const [svt, maths] = [await createMaterial("SVT"), await createMaterial("Mathématiques")]
      const sheet = { remember: "À retenir" }
      const withSheet = async (given: Parameters<typeof createCourse>[0], essential: Parameters<typeof createEssential>[1] = {}) => {
        const course = await createCourse({ level, material: svt, ...given })
        await createEssential(course, { sheet, ...essential })
        return course
      }
      const second = await withSheet({ name: "Cellule", series })
      const first = await withSheet({ name: "Thalès", material: maths })
      await createEssential(first, { sheet })
      await withSheet({ status: "draft" })
      await withSheet({}, { status: "draft" })
      await withSheet({}, { sheet: {} })
      await withSheet({ level: await createLevel() })

      const page = await call(audienceOf([level.id, series.id]))
      expect(page).toEqual({
        rows: [
          { slug: first.slug, name: "Thalès", levelName: "Tle", seriesName: null, materialName: "Mathématiques" },
          { slug: second.slug, name: "Cellule", levelName: "Tle", seriesName: "D", materialName: "SVT" },
        ],
        page: 1,
        pages: 1,
      })
      expect(await call(audienceOf())).toEqual({ rows: [], page: 1, pages: 1 })
    }),
  )

  test(
    "24 leçons par page ; une page hors bornes est ramenée à la plus proche",
    inRollback(async () => {
      const [level, material] = [await createLevel(), await createMaterial()]
      for (let index = 0; index < 25; index++) await createEssential(await createCourse({ level, material }), { sheet: { remember: "r" } })
      const [first, last] = [await call(audienceOf([level.id, null])), await call(audienceOf([level.id, null]), "9")]
      expect([first.rows.length, last.rows.length, last.page, last.pages]).toEqual([24, 1, 2, 2])
      expect(new Set(slugs([...first.rows, ...last.rows])).size).toBe(25)
    }),
  )
})
