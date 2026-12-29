import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { StudentClassroomQuery } from "#server/infrastructure/classroom/queries/student-classroom-query.ts"
import { done, gap, leave, queriesOf, session, student, treated, update } from "../../assessment/queries/support.ts"
import {
  createClassroom,
  createEssential,
  createLevel,
  createSeries,
  defined,
  exerciseOf,
  lessonWide,
} from "../../catalog/queries/support.ts"
import { ago, assign, createCourse, createMaterial, databaseAt, join, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

/** Relevé en Ruby : le même nombre avec ou sans enseignant (ADR-0067). */
const QUERIES = 6
const read = ({ id }: { id: number }) => new StudentClassroomQuery().call({ studentId: id })

async function setup() {
  const school = await create("schools", { name: "Lycée Classique" })
  const [level, series] = [await createLevel("Tle"), await createSeries("D")]
  const given = { school_id: school.id, level_id: level.id, series_id: series.id, name: "Tle D 1", school_year: "2026-2027" }
  const classroom = await createClassroom(given)
  const awa = await student(classroom.id)
  const svt = await createMaterial("SVT")
  const course = await createCourse({ material: svt, name: "Génétique", level })
  const essential = await createEssential(course)
  const call = async () => defined(await read(awa))
  const exercise = (title: string, of = essential) => exerciseOf(of, { title })
  return { school, level, classroom, awa, svt, course, essential, call, exercise }
}

test("l'en-tête de la classe principale, sans aucune liste d'élèves", async () => {
  const { school, classroom, call } = await setup()
  await student(classroom.id, { first_name: "Koffi", last_name: "Yapo" })
  const row = await call()
  expect(row).toEqual({
    publicId: classroom.public_id,
    classroomName: "Tle D 1",
    levelName: "Tle",
    seriesName: "D",
    schoolName: "Lycée Classique",
    schoolPublicId: school.public_id,
    schoolYear: "2026-2027",
    hasTeacher: false,
    courses: [],
    pendingGaps: [],
    treatedExercises: [],
  })
  expect(JSON.stringify(row)).not.toContain("Yapo")
})

test("hasTeacher : un enseignant de cette classe, en autant de requêtes", async () => {
  const { school, classroom, call } = await setup()
  const counted = async () => {
    const { result, statements } = await queriesOf(call)
    return [result.hasTeacher, statements.length]
  }
  await teacherOf({ school, classrooms: [await createClassroom({ school_id: school.id })] })
  expect(await counted()).toEqual([false, QUERIES])
  await teacherOf({ school, classrooms: [classroom] })
  expect(await counted()).toEqual([true, QUERIES])
})

test("hasTeacher : ni un enseignant anonymisé, ni celui d'une classe secondaire", async () => {
  const { school, classroom, awa, call } = await setup()
  const secondary = await createClassroom({ school_id: school.id })
  await join(secondary.id, awa.id)
  await teacherOf({ school, classrooms: [secondary] })
  await teacherOf({ school, classrooms: [classroom], anonymized_at: new Date() })
  expect((await call()).hasTeacher).toBe(false)
  await teacherOf({ school, classrooms: [classroom] })
  expect((await call()).hasTeacher).toBe(true)
})

test("une classe sans série", async () => {
  expect(await read(await student((await createClassroom()).id))).toMatchObject({ seriesName: null })
})

test("sans classe principale active : null", async () => {
  const { classroom } = await setup()
  const [left, secondary] = [await student(classroom.id), await student()]
  await leave(left.id)
  await join(classroom.id, secondary.id)
  const archived = await student((await createClassroom({ status: "archived" })).id)
  for (const pupil of [await student(), archived, left, secondary]) expect(await read(pupil)).toBeNull()
})

test("CA-4 : les cours des exercices assignés, une fois chacun, le plus récemment assigné d'abord, avec leur compte", async () => {
  const { level, classroom, svt, course, exercise, call } = await setup()
  const other = async (name: string, given: object = {}) => createEssential(await createCourse({ material: svt, name, level, ...given }))
  const functions = await createCourse({ material: await createMaterial("Mathématiques"), name: "Fonctions", level })
  await assign(classroom, await exercise("Méiose"), { assigned_at: ago(0, 3) })
  await assign(classroom, await exercise("Mitose"), { assigned_at: ago(0, 2) })
  await assign(classroom, await exercise("Dérivées", await createEssential(functions)), { assigned_at: ago(0, 1) })
  await other("Sans exercice assigné")
  await assign(classroom, await exercise("Retiré", await other("Retiré")), { status: "archived" })
  await assign(classroom, await exercise("Brouillon", await other("Brouillon", { status: "draft" })))

  expect((await call()).courses).toMatchObject([
    { slug: functions.slug, name: "Fonctions", materialSlug: "mathematiques", assignedCount: 1 },
    { slug: course.slug, name: "Génétique", materialSlug: "svt", assignedCount: 2 },
  ])
})

test("CA-E3 : les fiches à revoir de l'élève, la plus récente d'abord, de son niveau seulement", async () => {
  const { awa, course, essential, call } = await setup()
  const recent = await createEssential(course, { name: "Récente" })
  await gap(awa.id, essential.id, { created_at: ago(2) })
  await gap(awa.id, recent.id, { created_at: ago(1) })
  await gap(awa.id, (await createEssential(course)).id, { status: "remediated" })
  await gap(awa.id, (await createEssential(course, { status: "archived" })).id)
  await gap((await student()).id, essential.id)
  await gap(awa.id, (await createEssential(await createCourse())).id)

  expect((await call()).pendingGaps).toEqual([
    { essentialName: "Récente", essentialSlug: recent.slug, courseSlug: course.slug },
    { essentialName: essential.name, essentialSlug: essential.slug, courseSlug: course.slug },
  ])
})

test("CA-6 : les exercices traités, avec le meilleur score et la dernière session, le plus récemment terminé d'abord", async () => {
  const { awa, exercise, call } = await setup()
  const twice = await exercise("Refait")
  await treated(awa.id, twice.id, 80, { completed_at: ago(0, 3) })
  const last = await treated(awa.id, twice.id, 40, { completed_at: ago(0, 1) })
  await treated(awa.id, (await exercise("Une fois")).id, 65, { completed_at: ago(0, 2) })
  await session(awa.id, (await exercise("Commencé")).id)
  await session(awa.id, (await exercise("Abandonné")).id, { status: "abandoned" })
  await done((await student()).id, (await exercise("Autre élève")).id, 100)
  await done(awa.id, (await exercise("Autre niveau", await createEssential(await createCourse()))).id, 90)

  const rows = (await call()).treatedExercises
  expect(rows.map(({ title, bestScorePercent, exerciseType }) => [title, bestScorePercent, exerciseType])).toEqual([
    ["Refait", 80, "fixation"],
    ["Une fois", 65, "fixation"],
  ])
  expect(rows[0]).toMatchObject({
    lastSessionPublicId: last.public_id,
    lastCompletedAt: ago(0, 1),
    exercisePublicId: twice.public_id,
    materialName: "SVT",
    materialSlug: "svt",
    materialCategory: "science",
  })
})

test("un exercice traité puis dépublié reste dans les exercices traités", async () => {
  const { awa, exercise, call } = await setup()
  const archived = await exercise("Archivé ensuite")
  await done(awa.id, archived.id, 60)
  await update("exercises", archived.id, { status: "archived", archived_at: new Date() })
  expect((await call()).treatedExercises.map(({ title }) => title)).toEqual(["Archivé ensuite"])
})

test("autant de requêtes avec un exercice qu'avec cinq", async () => {
  const { level, classroom, awa, svt, exercise, call } = await setup()
  const add = async (title: string) => {
    await assign(classroom, await exercise(title, await createEssential(await createCourse({ material: svt, level }))))
    await done(awa.id, (await exercise(`${title} fait`)).id, 70)
  }
  await add("E0")
  const { statements } = await queriesOf(call)
  for (const index of [1, 2, 3, 4]) await add(`E${index}`)
  const five = await queriesOf(call)
  expect(five.statements).toHaveLength(statements.length)
  expect([five.result.courses.length, five.result.treatedExercises.length]).toEqual([5, 5])
})

test("la classe principale seulement", async () => {
  const { classroom, awa, exercise, call } = await setup()
  const other = await createClassroom()
  await join(other.id, awa.id)
  await assign(other, await exercise("Ailleurs"))
  expect(await call()).toMatchObject({ publicId: classroom.public_id, courses: [] })
})

test("un exercice de toute la leçon paraît dans le cours, et une fois rendu dans les exercices traités", async () => {
  const { classroom, awa, course, call } = await setup()
  const wide = await lessonWide(course, { title: "Bilan de la leçon" })
  await assign(classroom, wide)
  await done(awa.id, wide.id, 80)
  const row = await call()
  expect(row.courses.map(({ slug, assignedCount }) => [slug, assignedCount])).toEqual([[course.slug, 1]])
  expect(row.treatedExercises.map(({ title }) => title)).toEqual(["Bilan de la leçon"])
})
