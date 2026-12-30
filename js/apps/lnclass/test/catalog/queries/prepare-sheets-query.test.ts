import { db, jsonb } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"

import { Actor } from "@lnclass/domain/identity/entities/actor"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { type Prepare, type PrepareSheet, PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { stateKey } from "#server/infrastructure/classroom/queries/catalog-assignment-targets-query.ts"
import {
  actor,
  assign,
  countQueries,
  createClassroom,
  createCourse,
  createEssential,
  createExercise,
  createQuestion,
  createSeries,
  createSession,
  createStudent,
  createSubject,
  createTeacher,
  daysAgo,
  defined,
  exerciseOf,
  hoursAgo,
  joinClassroom,
  lessonWide,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

type Context = Awaited<ReturnType<typeof setup>>
type Options = { classroomPublicId?: string; only?: string[] }

const setup = async () => {
  const course = await createCourse({ name: "Thalès" })
  const n1 = await createEssential(course, { name: "Notion 1", position: 1, sheet: { remember: "À retenir 1" } })
  const n2 = await createEssential(course, { name: "Notion 2", position: 2 })
  const n3 = await createEssential(course, { name: "Notion 3", position: 3 })
  // Créés dans le désordre : l'ordre vient des notions, pas de l'insertion.
  const e3 = await exerciseOf(n3, { title: "Ex 3" })
  const e1 = await exerciseOf(n1, { title: "Ex 1", hint: "Relis l'énoncé." })
  const e2 = await exerciseOf(n2, { title: "Ex 2" })
  const w2 = await lessonWide(course, { title: "Large 2", position: 12 })
  const w1 = await lessonWide(course, { title: "Large 1", position: 11 })
  const student = await createStudent()
  return {
    course,
    n1,
    n2,
    n3,
    e1,
    e2,
    e3,
    w1,
    w2,
    student,
    call: (by: Actor | null = null, options: Options = {}) =>
      new PrepareSheetsQuery().call({ courseSlug: course.slug, actor: by, ...options }),
    asStudent: actor("student", student.id),
    /** Les questions d'un exercice de la première notion, lu sans copie ou par l'élève. */
    questionsOf: async ({ public_id }: { public_id: string }, by: Actor | null = null) =>
      defined((await new PrepareSheetsQuery().call({ courseSlug: course.slug, actor: by })).exercise(public_id)).questions,
  }
}
const withLesson = (check: (context: Context) => Promise<void>) => inRollback(async () => check(await setup()))
const team = actor("team")
const titles = ({ exercises }: PrepareSheet) => exercises.map(({ title }) => title)
const allTitles = (prepare: Prepare) => prepare.interros.flatMap(titles)
const attempt = (session: { id: number }, question: { id: number }, given: Record<string, unknown>) =>
  create("question_attempts", {
    exercise_session_id: session.id,
    question_id: question.id,
    answered_at: new Date(),
    selected_answer_ids: [],
    ...given,
  })

describe("feuilles", () => {
  test(
    "une feuille par notion dans l'ordre des notions, puis « Toute la leçon » par position, numérotées",
    withLesson(async ({ course, call }) => {
      const prepare = await call()
      expect(
        prepare.interros.map((sheet) => [sheet.kind, sheet.domId, sheet.title, sheet.note, sheet.number, sheet.total, titles(sheet)]),
      ).toEqual([
        ["notion", "notion-notion-1", "Notion 1", "À retenir 1", 1, 4, ["Ex 1"]],
        ["notion", "notion-notion-2", "Notion 2", null, 2, 4, ["Ex 2"]],
        ["notion", "notion-notion-3", "Notion 3", null, 3, 4, ["Ex 3"]],
        ["lesson_wide", "toute-la-lecon", null, null, 4, 4, ["Large 1", "Large 2"]],
      ])
      expect(prepare.interros[3]?.exercises.map(({ number }) => number)).toEqual([1, 2])
      expect(prepare).toMatchObject({ courseName: "Thalès", devoirs: [], targets: null, bare: [] })
      const names = await db()
        .selectFrom("courses")
        .innerJoin("materials", "materials.id", "material_id")
        .innerJoin("levels", "levels.id", "level_id")
        .where("courses.id", "=", course.id)
        .select(["materials.name as materialName", "levels.name as levelName"])
        .executeTakeFirst()
      expect(prepare).toMatchObject(defined(names))
    }),
  )

  test(
    "sans exercice de toute la leçon, pas de feuille de toute la leçon",
    withLesson(async ({ course, call }) => {
      await db()
        .updateTable("exercises")
        .set({ status: "archived", archived_at: new Date() })
        .where("course_id", "=", course.id)
        .where("essential_id", "is", null)
        .execute()
      expect((await call()).interros).toHaveLength(3)
    }),
  )

  test(
    "chaque exercice porte son indice, sa figure citée et son énoncé",
    withLesson(async ({ course, e1, call }) => {
      const figures = jsonb([{ key: "tri", kind: "triangle", params: {}, description: "Un triangle", controls: [] }])
      await db().updateTable("courses").set({ figures }).where("id", "=", course.id).execute()
      await db().updateTable("exercises").set({ figure_key: "tri", statement: "Dans le triangle ABC…" }).where("id", "=", e1.id).execute()
      const [first, second] = (await call()).interros
      expect(first?.exercises[0]).toMatchObject({
        hint: "Relis l'énoncé.",
        statement: "Dans le triangle ABC…",
        figure: { description: "Un triangle" },
        status: "published",
      })
      expect(second?.exercises[0]).toMatchObject({ hint: null, figure: null })
    }),
  )

  test(
    "les sujets : une section à part ; un sujet sans exercice visible, ou d'une autre leçon, n'y figure pas",
    withLesson(async (context) => {
      const { course, call, asStudent } = context
      const subject = await createSubject(course, "Sujet A", "Thalès, réciproque")
      await createSubject(course, "Sujet vide", "Rien")
      const foreign = await createSubject(await createCourse(), "Ailleurs", "Rien")
      const owner = { course_id: course.id }
      for (const [title, position, status] of [
        ["S1 ex 2", 31, "published"],
        ["S1 ex 1", 30, "published"],
        ["S1 brouillon", 32, "draft"],
      ] as const) {
        await createExercise(owner, { subject_id: subject.id, title, position, status })
      }
      await createExercise(owner, { subject_id: foreign.id, title: "Étranger" })

      const { devoirs } = await call(asStudent)
      expect(devoirs.map((sheet) => [sheet.kind, sheet.title, sheet.note, sheet.number, sheet.total, sheet.domId, titles(sheet)])).toEqual([
        ["subject", "Sujet A", "Thalès, réciproque", 1, 1, `sujet-${subject.position}`, ["S1 ex 1", "S1 ex 2"]],
      ])
      expect((await call(team)).devoirs[0]?.exercises).toHaveLength(3)
    }),
  )

  test(
    "une notion sans exercice visible garde son repère dans bare ; une notion en brouillon, pour l'équipe seulement",
    withLesson(async ({ course, call }) => {
      const empty = await createEssential(course, { name: "Vide" })
      await exerciseOf(empty, { status: "draft", title: "Brouillon" })
      await createEssential(course, { name: "Notion brouillon", status: "draft" })
      const prepare = await call()
      expect(prepare.interros.filter(({ kind }) => kind === "notion")).toHaveLength(3)
      expect(prepare.bare).toEqual([{ essentialSlug: "vide", title: "Vide" }])
      expect((await call(team)).bare.map(({ title }) => title)).toEqual(["Notion brouillon"])
    }),
  )

  test(
    "l'élève ne voit ni brouillon, ni archivé, ni notion non publiée, ni autre leçon ; l'équipe voit les brouillons",
    withLesson(async (context) => {
      const { course, n1, call, asStudent } = context
      await exerciseOf(n1, { status: "draft", title: "Brouillon", position: 50 })
      await exerciseOf(n1, { status: "archived", title: "Archivé" })
      // Seul archived_at écarte celui-ci : son statut dit encore « publié ».
      await exerciseOf(n1, { title: "Publié archivé", archived_at: new Date() })
      await lessonWide(course, { status: "draft", title: "Large brouillon", position: 60 })
      await exerciseOf(await createEssential(course, { status: "draft" }), { title: "Sous notion brouillon" })
      await lessonWide(await createCourse(), { title: "Autre leçon large" })

      expect(allTitles(await call(asStudent))).toEqual(["Ex 1", "Ex 2", "Ex 3", "Large 1", "Large 2"])
      expect(allTitles(await call(team))).toEqual([
        "Ex 1",
        "Brouillon",
        "Ex 2",
        "Ex 3",
        "Sous notion brouillon",
        "Large 1",
        "Large 2",
        "Large brouillon",
      ])
    }),
  )

  test(
    "une leçon sans exercice, ou un cours inconnu : des listes vides",
    withLesson(async () => {
      const call = (courseSlug: string) => new PrepareSheetsQuery().call({ courseSlug, actor: null })
      expect((await call((await createCourse()).slug)).sheets).toEqual([])
      expect(await call("inconnu")).toBe(PrepareSheetsQuery.EMPTY)
    }),
  )

  test(
    "on retrouve un exercice, sa feuille, et une feuille par son ancre ; inconnu : null",
    withLesson(async ({ course, e2, call }) => {
      const subject = await createSubject(course, "Sujet A", "Thalès")
      await createExercise({ course_id: course.id }, { subject_id: subject.id, position: 30 })
      const prepare = await call()
      expect(prepare.exercise(e2.public_id)?.title).toBe("Ex 2")
      expect(prepare.sheetOf(e2.public_id)?.title).toBe("Notion 2")
      expect(["notion-notion-2", `sujet-${subject.position}`].map((domId) => prepare.sheet(domId)?.title)).toEqual(["Notion 2", "Sujet A"])
      expect(prepare.sheet("toute-la-lecon")).toMatchObject({
        exercises: [{ title: "Large 1" }, { title: "Large 2" }],
        progressId: "sheet-progress-toute-la-lecon",
      })
      for (const found of [
        prepare.exercise("inconnu"),
        prepare.sheetOf("inconnu"),
        prepare.sheet("sujet-9"),
        PrepareSheetsQuery.EMPTY.sheet("toute-la-lecon"),
      ]) {
        expect(found).toBeNull()
      }
    }),
  )

  test(
    "le nombre de requêtes ne suit pas le nombre d'exercices",
    withLesson(async ({ n1, call, asStudent }) => {
      const before = await countQueries(() => call(asStudent))
      for (let index = 0; index < 4; index++) await exerciseOf(n1)
      expect(await countQueries(() => call(asStudent))).toBe(before)
    }),
  )
})

describe("questions", () => {
  test(
    "ordre, type de feuille, propositions par position, unité, indice et points, sans correction",
    withLesson(async ({ n1, questionsOf, asStudent }) => {
      const exercise = await exerciseOf(n1, { questions: 0 })
      await createQuestion(exercise, "fill_blank", ["AC", "CA"], { hint: "Pense au rapport.", points: 2.5 })
      await createQuestion(exercise, "numeric", ["6"], { unit: "cm", hint: " " })
      await createQuestion(exercise, "true_false", ["Vrai", "Faux"], { right: 1 })
      await createQuestion(exercise, "single_choice", ["un", "deux", "trois"], { right: 1 })
      await createQuestion(exercise, "multiple_correct_2", ["1", "2", "3", "4", "5"], { right: 2 })
      await createQuestion(exercise, "multiple_correct_3", ["1", "2", "3", "4", "5"], { right: 3 })

      const questions = await questionsOf(exercise, asStudent)
      expect(questions.map(({ number, kind, expected, multiple }) => [number, kind, expected, multiple])).toEqual([
        [1, "fill_in", 1, false],
        [2, "calculation", 1, false],
        [3, "true_false", 1, false],
        [4, "mcq", 1, false],
        [5, "mcq", 2, true],
        [6, "mcq", 3, true],
      ])
      expect(questions.map(({ verdict, response }) => verdict ?? response)).toEqual(Array(6).fill(null))
      expect(questions[0]).toMatchObject({ hint: "Pense au rapport.", points: 2.5, unit: null, choices: null, play: null })
      expect(questions[1]).toMatchObject({ hint: null, points: 1, unit: "cm" })
      expect(questions[3]?.choices).toEqual([
        { index: 0, letter: "A", content: "un", picked: false },
        { index: 1, letter: "B", content: "deux", picked: false },
        { index: 2, letter: "C", content: "trois", picked: false },
      ])
    }),
  )

  test(
    "les autres types gardent la question de la session de lecture ; ordre et relier sont mélangés",
    withLesson(async ({ n1, questionsOf }) => {
      const exercise = await exerciseOf(n1, { questions: 0 })
      await createQuestion(exercise, "select", ["a", "b"], { right: 1 })
      await createQuestion(exercise, "ordering", ["un", "deux", "trois"])
      await createQuestion(exercise, "matching", [
        ["a", "1"],
        ["b", "2"],
        ["c", "3"],
      ])
      await createQuestion(exercise, "written", [], { starter: "On sait que" })

      const questions = await questionsOf(exercise)
      expect(questions.map(({ kind, verdict, choices }) => [kind, verdict, choices])).toEqual(Array(4).fill(["other", null, null]))
      const [select, ordering, matching, written] = questions.map(({ play }) => defined(play))
      expect([select, ordering, matching, written].map((play) => play?.kindName)).toEqual(["select", "ordering", "matching", "written"])
      expect(select?.answers.map(({ index, content }) => [index, content])).toEqual([
        [0, "a"],
        [1, "b"],
      ])
      expect(ordering?.items.map(({ index }) => index)).toEqual([0, 1, 2])
      expect(ordering?.items.map(({ content }) => content)).not.toEqual(["un", "deux", "trois"])
      expect(matching?.prompts).toEqual(["a", "b", "c"])
      expect(matching?.items.map(({ content }) => content)).not.toEqual(["1", "2", "3"])
      expect(matching?.items.map(({ content }) => content).toSorted()).toEqual(["1", "2", "3"])
      expect(written).toMatchObject({ answers: [], items: [], starter: "On sait que" })
    }),
  )

  test(
    "l'image d'une question est portée par la question, avec son texte de remplacement",
    withLesson(async ({ n1, questionsOf }) => {
      const exercise = await exerciseOf(n1, { questions: 0 })
      const { id } = await createQuestion(exercise, "fill_blank", ["AC"])
      await createQuestion(exercise, "fill_blank", ["AC"])
      const image = await create("question_images", {
        question_id: id,
        alt: "Un triangle ABC",
        content_type: "image/jpeg",
        width: 40,
        height: 30,
      })
      const questions = await questionsOf(exercise)
      expect(questions[0]).toMatchObject({ id, image: { publicId: image.public_id, alt: "Un triangle ABC", width: 40, height: 30 } })
      expect(questions[1]?.image).toBeNull()
    }),
  )
})

describe("copie de l'élève", () => {
  test(
    "la dernière copie terminée corrige l'exercice : verdicts, réponse, propositions cochées",
    withLesson(async ({ n1, student, call, asStudent }) => {
      const exercise = await exerciseOf(n1, { title: "Ex copie", questions: 0 })
      const fill = await createQuestion(exercise, "fill_blank", ["AC"])
      const choice = await createQuestion(exercise, "single_choice", ["Juste", "Faux", "Autre"], { right: 1 })
      const skipped = await createQuestion(exercise, "fill_blank", ["AC"])
      await createQuestion(exercise, "numeric", ["6"])
      const written = await createQuestion(exercise, "written", [])
      const session = await createSession(student, exercise, {
        status: "completed",
        question_count: 5,
        answered_count: 5,
        correct_count: 1,
        score_percent: 20,
      })
      await attempt(session, fill, { correct: true, response_text: "AC" })
      await attempt(session, choice, { correct: false, selected_answer_ids: [defined(choice.answers[1]).id] })
      await attempt(session, skipped, { correct: false, unanswered: true })
      await attempt(session, written, { correct: false, response_text: "Mon texte" })

      const sheet = defined((await call(asStudent)).interros[0])
      const copy = defined(sheet.exercises.find((row) => row.publicId === exercise.public_id))
      expect(copy.copy).toEqual({ sessionPublicId: session.public_id, passed: false })
      // Sans tentative du tout : « sans réponse » ; une réponse rédigée n'est pas jugée par la machine.
      expect(copy.questions.map(({ verdict, response }) => [verdict, response])).toEqual([
        ["correct", "AC"],
        ["wrong", null],
        ["empty", null],
        ["empty", null],
        [null, "Mon texte"],
      ])
      expect(copy.questions[1]?.choices?.map(({ picked }) => picked)).toEqual([false, true, false])
      expect(sheet.passed).toBe(0)
    }),
  )

  test(
    "la plus récente l'emporte ; une copie commencée ne compte pas ; toutes justes, l'exercice est réussi et compté",
    withLesson(async (context) => {
      const { e1, e2, student, call, asStudent } = context
      const zero = { status: "completed", correct_count: 0, score_percent: 0 }
      await createSession(student, e1, { ...zero, completed_at: daysAgo(2) })
      const latest = await createSession(student, e1, { status: "completed", completed_at: hoursAgo(1) })
      await createSession(student, e1, { ...zero, completed_at: daysAgo(3) })
      await createSession(student, e2)

      const [first, second] = (await call(asStudent)).interros
      expect(first?.exercises[0]?.copy).toEqual({ sessionPublicId: latest.public_id, passed: true })
      expect([first?.passed, second?.passed, second?.exercises[0]?.copy]).toEqual([1, 0, null])
    }),
  )

  test(
    "la copie d'un autre élève n'est jamais lue ; hors élève, aucune copie",
    withLesson(async ({ e1, call, asStudent }) => {
      const other = await createStudent()
      await createSession(other, e1, { status: "completed" })
      for (const by of [asStudent, null, actor("team", other.id)]) expect((await call(by)).exercise(e1.public_id)?.copy).toBeNull()
    }),
  )

  test(
    "only : les seuls exercices demandés, identiques et au même numéro ; les feuilles restent",
    withLesson(async ({ course, n1, e1, student, call, asStudent }) => {
      const subject = await createSubject(course, "Sujet A", "Thalès")
      const owner = { course_id: course.id }
      await createExercise(owner, { subject_id: subject.id, title: "S1", position: 30 })
      const s2 = await createExercise(owner, { subject_id: subject.id, title: "S2", position: 31 })
      const extra = await exerciseOf(n1, { title: "Ex 1 bis", position: 40 })
      const done = await createSession(student, extra, { status: "completed" })
      const full = await call(asStudent)
      const partial = await call(asStudent, { only: [extra.public_id, s2.public_id, "inconnu"] })

      for (const { public_id } of [extra, s2]) {
        expect(partial.exercise(public_id)).toEqual(full.exercise(public_id))
        expect(partial.exercise(public_id)?.number).toBe(2)
      }
      expect(partial.exercise(extra.public_id)?.copy?.sessionPublicId).toBe(done.public_id)
      expect(partial.exercise(e1.public_id)).toBeNull()
      expect(partial.interros.map(({ domId }) => domId)).toEqual(full.interros.map(({ domId }) => domId))
      expect(partial.sheets.flatMap(titles)).toEqual(["Ex 1 bis", "S2"])
      expect((await call(asStudent, { only: [] })).sheets.flatMap(titles)).toEqual([])
    }),
  )

  test(
    "nextOpen : le suivant non fait, sinon le premier non fait, sinon rien ; « fait » = terminé, même raté",
    withLesson(async (context) => {
      const { course, student, call, asStudent } = context
      const n4 = await createEssential(course, { name: "Notion 4", position: 4 })
      const [a, b, c] = [await exerciseOf(n4), await exerciseOf(n4), await exerciseOf(n4)]
      const next = async (after: string, by: Actor | null = asStudent) =>
        defined((await call(by)).sheet("notion-notion-4")).nextOpen({ after })?.publicId ?? null
      const finish = (exercise: { id: number }) =>
        createSession(student, exercise, { status: "completed", correct_count: 0, score_percent: 0 })

      await finish(b)
      expect(await next(b.public_id)).toBe(c.public_id)
      await finish(c)
      expect(await next(c.public_id)).toBe(a.public_id)
      await finish(a)
      expect(await next(c.public_id)).toBeNull()
      expect(await next("inconnu", null)).toBe(a.public_id)
    }),
  )

  test(
    "CA-17 : un exercice assigné et pas rendu porte due, pour l'élève seulement ; rendu, non",
    withLesson(async ({ course, e2, student, call, asStudent }) => {
      const classroom = await createClassroom({ level_id: course.level_id })
      await joinClassroom(classroom, student, { primary: true, joined_at: daysAgo(9) })
      const assignment = await assign(classroom, e2)
      const due = async (by: Actor | null) =>
        (await call(by)).sheets.flatMap(({ exercises }) => exercises.filter((exercise) => exercise.due).map(({ title }) => title))
      expect(await due(asStudent)).toEqual(["Ex 2"])
      for (const by of [null, team]) expect(await due(by)).toEqual([])
      await createSession(student, e2, { status: "completed", classroom_assignment_id: assignment.id })
      expect(await due(asStudent)).toEqual([])
    }),
  )
})

describe("classes cibles", () => {
  test(
    "l'enseignant reçoit ses classes du niveau, avec l'assignation active de chaque exercice",
    withLesson(async ({ course, e2, call }) => {
      const school = await create("schools")
      const classroom = await createClassroom({ name: "3ème 1", level_id: course.level_id, school_id: school.id })
      await createClassroom({ name: "3ème 2", level_id: course.level_id, school_id: school.id })
      const teacher = await createTeacher(school, { classrooms: [classroom] })
      const assignment = await assign(classroom, e2, teacher)

      const targets = defined((await call(new Actor({ userId: teacher.id, role: "teacher", schoolId: school.id }))).targets)
      expect(targets.classrooms.map(({ name }) => name)).toEqual(["3ème 1"])
      expect(targets.states.get(stateKey(classroom.public_id, e2.public_id))?.assignmentPublicId).toBe(assignment.public_id)
    }),
  )

  test(
    "l'équipe, depuis une classe : cette seule cible, sans jour à saisir ; sans classe, ou pour un élève : aucune",
    withLesson(async ({ course, call, asStudent }) => {
      const classroom = await createClassroom({ name: "3e 2", level_id: course.level_id })
      await createClassroom({ name: "3e 3", level_id: course.level_id })
      const classroomPublicId = classroom.public_id
      const targets = defined((await call(team, { classroomPublicId })).targets)
      expect(targets.classrooms.map(({ publicId, name, needsSessionDays }) => [publicId, name, needsSessionDays])).toEqual([
        [classroomPublicId, "3e 2", false],
      ])
      expect(targets.states.size).toBe(0)
      expect((await call(team)).targets).toBeNull()
      expect((await call(asStudent, { classroomPublicId })).targets).toBeNull()
    }),
  )

  test(
    "l'équipe : une classe d'une autre série, d'un autre niveau ou archivée n'est pas une cible ; l'assignation active est portée",
    inRollback(async () => {
      const series = await createSeries("D")
      const course = await createCourse({ series })
      const exercise = await exerciseOf(await createEssential(course))
      const fitting = { level_id: course.level_id, series_id: series.id }
      const classroom = await createClassroom(fitting)
      const assignment = await assign(classroom, exercise)
      const targetsOf = async ({ public_id }: { public_id: string }) =>
        defined((await new PrepareSheetsQuery().call({ courseSlug: course.slug, actor: team, classroomPublicId: public_id })).targets)

      const targets = await targetsOf(classroom)
      expect(targets.scopeLabel).toMatch(/ D$/)
      expect(targets.classrooms.map(({ publicId }) => publicId)).toEqual([classroom.public_id])
      expect(targets.states.get(stateKey(classroom.public_id, exercise.public_id))).toEqual({
        assignmentPublicId: assignment.public_id,
        dueOn: assignment.due_on,
      })
      for (const given of [
        { ...fitting, series_id: (await createSeries()).id },
        { series_id: series.id },
        { ...fitting, status: "archived" },
      ]) {
        const none = await targetsOf(await createClassroom(given))
        expect([none.classrooms, none.states.size]).toEqual([[], 0])
      }
    }),
  )
})
