import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { TeacherHomeQuery } from "#server/infrastructure/classroom/queries/teacher-home-query.ts"
import { done, leave, queriesOf, session, student, update } from "../../assessment/queries/support.ts"
import { createClassroom, createLevel, createSeries, defined, lessonWide } from "../../catalog/queries/support.ts"
import { assign, createCourse, createMaterial, databaseAt, day, declare, join, setMaterials, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

type Id = { id: number }

async function setup() {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
  const [svt, tle] = [await createMaterial("SVT"), await createLevel("Tle", 700)]
  const classroomOf = (name: string, given: object = {}) => createClassroom({ school_id: school.id, level_id: tle.id, name, ...given })
  const classroom = await classroomOf("Tle D 1")
  const teacher = await teacherOf({ school, materials: [svt], classrooms: [classroom] })
  const declared = async (name: string, given: object = {}) => {
    const added = await classroomOf(name, given)
    await declare(teacher, added)
    return added
  }
  const give = async (due: number | null = null, given: { to?: Id; status?: string } = {}) => {
    const { to = classroom, status = "active" } = given
    return assign(to, await lessonWide(await createCourse()), { due_on: due === null ? null : day(due), status })
  }
  const home = ({ id }: Id = teacher, given: { schoolId?: number; today?: string } = {}) =>
    new TeacherHomeQuery().call({ teacherId: id, schoolId: school.id, ...given })
  const card = async () => {
    const [row, ...others] = (await home()).classrooms
    expect(others).toEqual([])
    return defined(row)
  }
  const levels = async () => (await home()).courseLevels.map(({ levelSlug, seriesSlug, label }) => [levelSlug, seriesSlug, label])
  return { school, svt, tle, classroomOf, classroom, teacher, declared, give, home, card, levels }
}

test("l'en-tête : l'établissement courant, son sigle, la matière ; plusieurs matières dans leur ordre", async () => {
  const { school, svt, teacher, home } = await setup()
  const row = await home()
  expect([row.schoolName, row.schoolSigle, row.isSeveralMaterials]).toEqual(["Lycée Classique d'Abidjan", null, false])
  expect(row.materials).toMatchObject([{ name: "SVT", category: "science", slug: "svt" }])

  await update("schools", school.id, { sigle: "LCA" })
  await setMaterials(teacher, school, [await createMaterial("Français"), svt])
  const both = await home()
  expect([both.schoolSigle, both.isSeveralMaterials, both.materials.map(({ name }) => name)]).toEqual(["LCA", true, ["Français", "SVT"]])
})

test("une classe déclarée : identifiant public, nom, niveau, élèves présents, devoirs actifs et retards", async () => {
  const { classroom, give, card } = await setup()
  for (let index = 0; index < 2; index++) await student(classroom.id)
  await leave((await student(classroom.id)).id)
  for (const status of ["active", "active", "archived"]) await give(null, { status })
  expect({ ...(await card()) }).toEqual({
    publicId: classroom.public_id,
    name: "Tle D 1",
    levelName: "Tle",
    activeStudentsCount: 2,
    activeAssignmentsCount: 2,
    lateStudentsCount: 0,
    lateAssignmentsCount: 0,
  })
})

test("CA-1 : les élèves présents qui n'ont pas terminé un devoir échu avant aujourd'hui, une fois chacun", async () => {
  const { classroom, give, card } = await setup()
  const [first, second] = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
  await leave((await student(classroom.id)).id)
  const overdue = [await give(-1), await give(-1)]
  await give(0)
  await give()
  await give(-2, { status: "archived" })
  for (const row of overdue) await done(first.id, row.assignable_id, 100, { classroom_assignment_id: row.id })
  const started = defined(overdue[0])
  await session(second.id, started.assignable_id, { classroom_assignment_id: started.id })
  expect(await card()).toMatchObject({ lateStudentsCount: 2, lateAssignmentsCount: 2, activeAssignmentsCount: 4 })
})

test("un devoir échu que tous ont terminé n'est pas en retard", async () => {
  const { classroom, give, card } = await setup()
  const pupil = await student(classroom.id)
  const row = await give(-3)
  await done(pupil.id, row.assignable_id, 100, { classroom_assignment_id: row.id })
  expect(await card()).toMatchObject({ lateStudentsCount: 0, lateAssignmentsCount: 0 })
})

test("à suivre : le plus de retards d'abord, puis le plus de devoirs actifs ; les autres dans l'ordre des classes", async () => {
  const { classroom, declared, give, home } = await setup()
  const [quiet, busy, late] = [await declared("Tle D 2"), await declared("Tle D 3"), await declared("Tle D 4")]
  for (const { id } of [quiet, busy, late, classroom]) await student(id)
  for (const [due, to] of [
    [null, busy],
    [null, busy],
    [null, classroom],
    [-1, late],
    [-1, await declared("Tle D 5")],
  ] as const)
    await give(due, { to })
  const row = await home()
  expect(row.toFollow.map(({ name }) => name)).toEqual(["Tle D 4", "Tle D 3", "Tle D 1"])
  expect(row.others.map(({ name }) => name)).toEqual(["Tle D 2", "Tle D 5"])
})

test("ses classes déclarées, actives, de l'année ; triées par niveau puis nom, les nombres comme des nombres", async () => {
  const { school, classroomOf, declared, teacher, home } = await setup()
  const sixth = (await createLevel("6ème", 600)).id
  await classroomOf("Tle D 2")
  await teacherOf({ school, classrooms: [await classroomOf("Tle C 1")] })
  await declared("Tle D 3", { status: "archived" })
  await declared("Tle D 4", { school_year: "2000-2001" })
  await declared("Tle A 1")
  for (const name of ["6ème 10", "6ème 2"]) await declared(name, { level_id: sixth })
  const names = async (today?: string) => (await home(teacher, today ? { today } : {})).classrooms.map(({ name }) => name)
  expect(await names()).toEqual(["6ème 2", "6ème 10", "Tle A 1", "Tle D 1"])
  expect(await names("2000-09-15")).toEqual(["Tle D 4"])
})

test("sans classe déclarée : ni classe, ni niveau", async () => {
  const { school, home } = await setup()
  expect(await home(await teacherOf({ school }))).toMatchObject({ classrooms: [], courseLevels: [], materials: [] })
})

test("les niveaux de cours : un par niveau et série, par niveau, sans série d'abord, puis par nom de série", async () => {
  const { tle, declared, levels } = await setup()
  const [third, first] = [await createLevel("3ème", 400), await createLevel("1ère", 600)]
  const [d, a, c] = [await createSeries("D"), await createSeries("A"), await createSeries("C")]
  for (const [level, series, name] of [
    [tle, d, "Tle D 2"],
    [tle, a, "Tle A 1"],
    [tle, null, "Tle 1"],
    [first, c, "1ère C 1"],
    [third, null, "3ème 2"],
    [third, null, "3ème 1"],
    [tle, d, "Tle D 3"],
  ] as const)
    await declared(name, { level_id: level.id, series_id: series?.id ?? null })
  expect(await levels()).toEqual([
    ["3eme", null, "3ème"],
    ["1ere", "c", "1ère C"],
    ["tle", null, "Tle"],
    ["tle", "a", "Tle A"],
    ["tle", "d", "Tle D"],
  ])
})

test("les niveaux de cours : ni classe archivée, ni autre année, ni classe non déclarée", async () => {
  const { school, classroomOf, declared, levels } = await setup()
  const level_id = async (name: string) => (await createLevel(name)).id
  await declared("4ème 1", { level_id: await level_id("4ème"), status: "archived" })
  await declared("5ème 1", { level_id: await level_id("5ème"), school_year: "2000-2001" })
  await teacherOf({ school, classrooms: [await classroomOf("6ème 1", { level_id: await level_id("6ème") })] })
  expect(await levels()).toEqual([["tle", null, "Tle"]])
})

test("ME-07 : seulement les classes et les niveaux de l'établissement courant, qu'il nomme", async () => {
  const { classroom, teacher, declared, home } = await setup()
  const other = await create("schools", { name: "Collège Saint-Michel" })
  await create("teacher_schools", { teacher_id: teacher.id, school_id: other.id, primary: false })
  const here = await declared("6ème 1", { level_id: (await createLevel("6ème", 600)).id })
  const there = await declared("6ème 1", { level_id: (await createLevel("5ème", 500)).id, school_id: other.id })

  const elsewhere = await home(teacher, { schoolId: other.id })
  expect((await home()).classrooms.map(({ publicId }) => publicId)).toEqual([here.public_id, classroom.public_id])
  expect(elsewhere.schoolName).toBe("Collège Saint-Michel")
  expect(elsewhere.classrooms.map(({ publicId }) => publicId)).toEqual([there.public_id])
  expect(elsewhere.courseLevels.map(({ label }) => label)).toEqual(["5ème"])
})

test("le nom court de chaque niveau et de sa série, pour son rond", async () => {
  const { declared, home } = await setup()
  await declared("6ème 1", { level_id: (await createLevel("6ème", 600)).id })
  await declared("Tle D 2", { series_id: (await createSeries("D")).id })
  expect((await home()).courseLevels.map(({ shortLabel }) => shortLabel)).toEqual(["6e", "Tle", "Tle D"])
})

test("sept requêtes au plus, quel que soit le nombre de niveaux", async () => {
  const { classroom, declared, give, home } = await setup()
  await join(classroom.id, (await student()).id)
  await give(-1)
  for (let index = 0; index < 4; index++)
    await declared(`Classe ${index}`, { level_id: (await createLevel()).id, series_id: (await createSeries()).id })
  const { result, statements } = await queriesOf(home)
  expect(result.courseLevels).toHaveLength(5)
  expect(statements.length).toBeLessThanOrEqual(7)
})
