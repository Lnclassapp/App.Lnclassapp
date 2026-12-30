import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { CourseDetailQuery } from "#server/infrastructure/catalog/queries/course-detail-query.ts"
import { LessonAnswerKeyQuery } from "#server/infrastructure/catalog/queries/lesson-answer-key-query.ts"
import { PublishedEssentialQuery } from "#server/infrastructure/catalog/queries/published-essential-query.ts"
import {
  actor,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createQuestion,
  createSeries,
  defined,
  exerciseOf,
  lessonWide,
  revisionFigure,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

describe("CourseDetailQuery", () => {
  const setup = async () => {
    const course = await createCourse({
      name: "Génétique et évolution",
      subtitle: "Du gène à l'espèce",
      level: await createLevel("Tle"),
      series: await createSeries("D"),
      material: await createMaterial("SVT"),
    })
    await create("action_text_rich_texts", {
      record_type: "Orm::Course",
      record_id: course.id,
      name: "content",
      body: "<div><strong>ADN</strong> et $x^2$</div>",
    })
    return {
      course,
      meiose: await createEssential(course, { name: "La méiose", subtitle: "Deux divisions" }),
      brouillon: await createEssential(course, { name: "Brouillon", status: "draft" }),
      mitose: await createEssential(course, { name: "La mitose" }),
      archivee: await createEssential(course, { name: "Archivée", status: "archived" }),
    }
  }
  const detail = async (role: string, slug: string) => defined(await new CourseDetailQuery().call({ slug, actor: actor(role) }))

  test(
    "le cours, ses badges, son statut et son contenu riche",
    inRollback(async () => {
      const { course } = await setup()
      expect((await detail("student", course.slug)).course).toMatchObject({
        slug: "genetique-et-evolution",
        name: "Génétique et évolution",
        subtitle: "Du gène à l'espèce",
        status: "published",
        levelName: "Tle",
        seriesName: "D",
        materialName: "SVT",
        materialSlug: "svt",
        materialCategory: "science",
        content: "<div><strong>ADN</strong> et $x^2$</div>",
      })
    }),
  )

  test.each([
    ["published", true],
    ["draft", false],
    ["archived", false],
  ])("cours %s : chaîne publiée %s (ReadPublishedPolicy)", (status, expected) =>
    inRollback(async () => {
      const course = await createCourse({ status })
      expect((await detail("team", course.slug)).course.isReadableChainPublished).toBe(expected)
    })(),
  )

  test(
    "un cours sans série, sans sous-titre ni contenu ; un slug inconnu : null",
    inRollback(async () => {
      const { slug } = await createCourse()
      expect((await detail("student", slug)).course).toMatchObject({ seriesName: null, subtitle: null, content: null })
      expect(await new CourseDetailQuery().call({ slug: "inconnu", actor: actor("team") })).toBeNull()
    }),
  )

  test(
    "hors équipe, les fiches publiées dans l'ordre, chacune avec son nombre d'exercices publiés",
    inRollback(async () => {
      const { course, meiose, mitose } = await setup()
      for (const status of ["published", "published", "draft"]) await exerciseOf(meiose, { status, questions: 0 })
      await exerciseOf(mitose, { status: "archived", questions: 0 })
      for (const role of ["student", "teacher", "school_admin"]) {
        expect((await detail(role, course.slug)).essentials).toEqual([
          { slug: meiose.slug, name: "La méiose", subtitle: "Deux divisions", status: "published", exercisesCount: 2 },
          { slug: mitose.slug, name: "La mitose", subtitle: null, status: "published", exercisesCount: 0 },
        ])
      }
    }),
  )

  test(
    "l'équipe lit toutes les fiches et tous leurs exercices",
    inRollback(async () => {
      const { course, meiose, brouillon } = await setup()
      for (const [essential, status] of [
        [meiose, "published"],
        [meiose, "draft"],
        [brouillon, "draft"],
      ] as const) {
        await exerciseOf(essential, { status, questions: 0 })
      }
      expect(
        (await detail("team", course.slug)).essentials.map(({ name, status, exercisesCount }) => [name, status, exercisesCount]),
      ).toEqual([
        ["La méiose", "published", 2],
        ["Brouillon", "draft", 1],
        ["La mitose", "published", 0],
        ["Archivée", "archived", 0],
      ])
    }),
  )
})

describe("LessonAnswerKeyQuery", () => {
  const setup = async () => {
    const course = await createCourse({ status: "draft", figures: [revisionFigure] })
    const n1 = await createEssential(course, { name: "Notion 1", status: "draft" })
    const n2 = await createEssential(course, { name: "Notion 2", status: "draft" })
    await lessonWide(course, { title: "Large", status: "draft", position: 1 })
    return {
      course,
      ex2: await exerciseOf(n2, { title: "Ex 2", status: "draft", position: 2 }),
      ex1: await exerciseOf(n1, { title: "Ex 1", status: "draft", position: 3, figure_key: "triangle-thales", questions: 1 }),
    }
  }
  const call = async (courseSlug: string) => defined(await new LessonAnswerKeyQuery().call({ courseSlug }))

  test(
    "les notions dans leur ordre, puis toute la leçon, quel que soit le statut ; la figure citée, null sinon",
    inRollback(async () => {
      const { course } = await setup()
      const key = await call(course.slug)
      expect(key.exercises.map(({ title, essentialName, figure }) => [title, essentialName, figure?.key ?? null])).toEqual([
        ["Ex 1", "Notion 1", "triangle-thales"],
        ["Ex 2", "Notion 2", null],
        ["Large", null, null],
      ])
      expect(key).toMatchObject({ courseSlug: course.slug, courseName: course.name, status: "draft", questionsCount: 5 })
    }),
  )

  test(
    "un exercice archivé est laissé de côté, par son statut ou sa date",
    inRollback(async () => {
      const { course } = await setup()
      await lessonWide(course, { title: "Statut", status: "archived" })
      await lessonWide(course, { title: "Date", archived_at: new Date() })
      expect((await call(course.slug)).exercises.map(({ title }) => title)).toEqual(["Ex 1", "Ex 2", "Large"])
    }),
  )

  test(
    "une question porte ses points, ses bonnes réponses, sa correction et son indice ; nombre et rédigé aussi",
    inRollback(async () => {
      const { course, ex1, ex2 } = await setup()
      await createQuestion(ex1, "single_choice", ["4", "5"], { right: 1, points: 2.5, explanation: "Parce que 4.", hint: "Compte." })
      await createQuestion(ex2, "numeric", ["12,5"], { numeric_tolerance: 0.1, unit: "cm" })
      await createQuestion(ex2, "written", [], { explanation: "Corrigé type rédigé." })

      const [first, second] = (await call(course.slug)).exercises
      expect(first?.questions[1]).toEqual({
        position: 2,
        content: "Question",
        kindName: "choice",
        points: 2.5,
        unit: null,
        numericTolerance: null,
        explanation: "Parce que 4.",
        hint: "Compte.",
        answers: [
          { content: "4", matchContent: null, correct: true, blank: 0 },
          { content: "5", matchContent: null, correct: false, blank: 0 },
        ],
      })
      expect(second?.questions.slice(-2)).toMatchObject([
        { kindName: "numeric", unit: "cm", numericTolerance: 0.1, answers: [{ content: "12,5" }] },
        { kindName: "written", explanation: "Corrigé type rédigé.", answers: [] },
      ])
    }),
  )

  test(
    "une leçon inconnue : null ; sans exercice : un corrigé vide",
    inRollback(async () => {
      expect(await new LessonAnswerKeyQuery().call({ courseSlug: "inconnue" })).toBeNull()
      expect((await call((await createCourse()).slug)).exercises).toEqual([])
    }),
  )
})

test(
  "PublishedEssentialQuery : la notion publiée d'une leçon publiée, sous sa leçon ; tout le reste : null",
  inRollback(async () => {
    const course = await createCourse()
    const hidden = await createCourse({ status: "draft" })
    const essential = await createEssential(course)
    const slug = (courseSlug: string, essentialSlug: string) => new PublishedEssentialQuery().slug({ courseSlug, essentialSlug })

    expect(await slug(course.slug, essential.slug)).toBe(essential.slug)
    expect(await slug(course.slug, "inconnue")).toBeNull()
    expect(await slug((await createCourse()).slug, essential.slug)).toBeNull()
    expect(await slug(course.slug, (await createEssential(course, { status: "draft" })).slug)).toBeNull()
    expect(await slug(hidden.slug, (await createEssential(hidden)).slug)).toBeNull()
  }),
)
