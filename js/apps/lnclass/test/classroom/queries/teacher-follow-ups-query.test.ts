import { type ClassroomAssignmentsTable, db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Selectable } from "kysely"
import { expect } from "vitest"
import { TeacherFollowUpsQuery } from "#server/infrastructure/classroom/queries/teacher-follow-ups-query.ts"
import { done, leave, queriesOf, student, update } from "../../assessment/queries/support.ts"
import { createClassroom, createLevel, defined, lessonWide } from "../../catalog/queries/support.ts"
import { assign, createCourse, createMaterial, databaseAt, declare, setMaterials, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-10-05T12:00:00Z")

type Id = { id: number }
const TODAY = "2026-10-05"
const inDays = (days: number): CalendarDate => addDays(TODAY, days)

async function setup() {
  const school = await create("schools")
  const [svt, level] = [await createMaterial("SVT"), await createLevel("Tle")]
  const classroomOf = (name: string, given: object = {}) =>
    createClassroom({ school_id: school.id, level_id: level.id, name, school_year: "2026-2027", ...given })
  const classroom = await classroomOf("Tle D 2")
  const teacher = await teacherOf({ school, materials: [svt], classrooms: [classroom] })
  const pupils = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
  const followUps = ({ id }: Id = teacher, of: Id = school) =>
    new TeacherFollowUpsQuery().call({ teacherId: id, schoolId: of.id, today: TODAY })
  const give = async (title: string, due_on: CalendarDate | null, given: { to?: Id; material?: Id; status?: string } = {}) => {
    const { to = classroom, material = svt, status = "active" } = given
    return assign(to, await lessonWide(await createCourse({ material, level }), { title }), { due_on, status })
  }
  const titles = async () => (await followUps()).map(({ exerciseTitle }) => exerciseTitle)
  return { school, svt, classroomOf, classroom, teacher, pupils, followUps, give, titles }
}

async function handIn({ id, assignable_id }: Selectable<ClassroomAssignmentsTable>, ...pupils: Id[]) {
  for (const pupil of pupils) await done(pupil.id, assignable_id, 80, { classroom_assignment_id: id })
}

test("CA-3 : en retard d'abord, puis à rendre bientôt, avec la classe, l'échéance et qui ne l'a pas fait", async () => {
  const { svt, classroom, pupils, followUps, give } = await setup()
  await handIn(await give("Photosynthèse", inDays(3)), defined(pupils[0]))
  const late = await give("Respiration", inDays(-1))

  const [first, second, ...others] = await followUps()
  expect(first).toEqual({
    publicId: late.public_id,
    exerciseTitle: "Respiration",
    classroomPublicId: classroom.public_id,
    classroomName: "Tle D 2",
    dueOn: inDays(-1),
    pending: 3,
    present: 3,
    done: 0,
    materialName: "SVT",
    materialSlug: svt.slug,
    materialCategory: "science",
  })
  expect(second).toMatchObject({ exerciseTitle: "Photosynthèse", pending: 2, present: 3, done: 1 })
  expect(others).toEqual([])
})

test("CA-3, hors de la semaine : dû dans 10 jours, en retard de 15, fait par tous et échu, retiré, d'une autre matière", async () => {
  const { pupils, give, titles } = await setup()
  await give("Dans dix jours", inDays(10))
  await give("Il y a quinze jours", inDays(-15))
  await handIn(await give("Fait par tous et échu", inDays(-1)), ...pupils)
  await handIn(await give("Fait par tous, dû aujourd'hui", inDays(0)), ...pupils)
  await give("Retiré", inDays(1), { status: "archived" })
  await give("Maths", inDays(1), { material: await createMaterial("Mathématiques") })
  expect(await titles()).toEqual([])
})

test("sans échéance : dans la semaine tant qu'un élève ne l'a pas fait", async () => {
  const { pupils, followUps, give } = await setup()
  const row = await give("Sans échéance", null)
  expect(await followUps()).toMatchObject([{ exerciseTitle: "Sans échéance", dueOn: null }])
  await handIn(row, ...pupils)
  expect(await followUps()).toEqual([])
})

test("CA-3 : les bornes comptent : dans 7 jours, en retard de 14 ; sans échéance en dernier", async () => {
  const { give, titles } = await setup()
  await give("Sans échéance", null)
  await give("Dans sept jours", inDays(7))
  await give("Il y a quatorze jours", inDays(-14))
  expect(await titles()).toEqual(["Il y a quatorze jours", "Dans sept jours", "Sans échéance"])
})

test("CA-G7 : dû dans 3 jours et fait par tous les présents : dans la semaine", async () => {
  const { pupils, followUps, give } = await setup()
  await handIn(await give("Fait par tous", inDays(3)), ...pupils)
  expect(await followUps()).toMatchObject([{ exerciseTitle: "Fait par tous", pending: 0, done: 3, present: 3 }])
})

test("CA-G6 : la ligne compte qui l'a fait, une fois par élève, sur les présents", async () => {
  const { pupils, followUps, give } = await setup()
  const row = await give("Photosynthèse", inDays(3))
  await handIn(row, ...pupils.slice(0, 2), defined(pupils[0]))
  expect(await followUps()).toMatchObject([{ done: 2, present: 3, pending: 1 }])
})

test("seuls comptent les présents : ni un élève parti, ni un anonymisé", async () => {
  const { pupils, followUps, give } = await setup()
  const [left, anonymized, present] = pupils.map(({ id }) => id) as [number, number, number]
  const row = await give("Photosynthèse", inDays(1))
  await handIn(row, { id: left })
  await leave(left)
  await update("users", anonymized, { anonymized_at: new Date() })
  expect(await followUps()).toMatchObject([{ pending: 1, present: 1, done: 0 }])
  await handIn(row, { id: present })
  expect(await followUps()).toMatchObject([{ pending: 0, present: 1, done: 1 }])
})

test("rien à suivre : une classe sans élève présent, un enseignant sans classe", async () => {
  const { school, svt, classroomOf, teacher, followUps, give } = await setup()
  const empty = await classroomOf("Tle D 3")
  await declare(teacher, empty)
  await give("Photosynthèse", inDays(1), { to: empty })
  expect(await followUps()).toEqual([])
  expect(await followUps(await teacherOf({ school, materials: [svt] }))).toEqual([])
})

test("ses classes actives de l'année : ni celle d'un collègue, ni une archivée, ni celle de l'an dernier", async () => {
  const { classroomOf, teacher, followUps, give } = await setup()
  const colleague = await classroomOf("Collègue")
  const [archived, lastYear] = [
    await classroomOf("Archivée", { status: "archived" }),
    await classroomOf("Avant", { school_year: "2025-2026" }),
  ]
  await declare(teacher, archived, lastYear)
  for (const to of [colleague, archived, lastYear]) {
    await student(to.id)
    await give("Ailleurs", inDays(1), { to })
  }
  expect(await followUps()).toEqual([])
})

test("à même échéance : par nom de classe, puis par assignation", async () => {
  const { classroomOf, teacher, followUps, give } = await setup()
  const second = await classroomOf("Tle D 1")
  await declare(teacher, second)
  await student(second.id)
  await give("B", inDays(2))
  await give("A", inDays(2), { to: second })
  await give("C", inDays(2))
  expect((await followUps()).map(({ classroomName, exerciseTitle }) => [classroomName, exerciseTitle])).toEqual([
    ["Tle D 1", "A"],
    ["Tle D 2", "B"],
    ["Tle D 2", "C"],
  ])
})

test("CA-4 : un nombre fixe de requêtes, quel que soit le nombre de classes", async () => {
  const { classroomOf, teacher, followUps, give } = await setup()
  await give("Une", inDays(1))
  const one = await queriesOf(followUps)
  for (const index of [1, 2, 3]) {
    const to = await classroomOf(`Autre ${index}`)
    await declare(teacher, to)
    await student(to.id)
    await give(`Autre ${index}`, inDays(1), { to })
  }
  const four = await queriesOf(followUps)
  expect(four.result).toHaveLength(4)
  expect(four.statements).toHaveLength(one.statements.length)
})

test("ME-07 : les devoirs de l'établissement courant seulement", async () => {
  const { svt, teacher, classroomOf, followUps, give } = await setup()
  const other = await create("schools")
  const there = await classroomOf("Tle D 2", { school_id: other.id })
  await create("teacher_schools", { teacher_id: teacher.id, school_id: other.id, primary: false })
  await setMaterials(teacher, other, [svt])
  await declare(teacher, there)
  await student(there.id)
  const [here, away] = [await give("Ici", inDays(1)), await give("Là-bas", inDays(1), { to: there })]
  expect((await followUps()).map(({ publicId }) => publicId)).toEqual([here.public_id])
  expect((await followUps(teacher, other)).map(({ publicId }) => publicId)).toEqual([away.public_id])
})

test("ni la classe ni la matière d'un collègue, ni une matière enseignée dans un autre établissement", async () => {
  const { school, svt, classroomOf, teacher, give, titles } = await setup()
  const [maths, french] = [await createMaterial("Mathématiques"), await createMaterial("Français")]
  const theirs = await classroomOf("Collègue")
  await student(theirs.id)
  await teacherOf({ school, materials: [svt, maths], classrooms: [theirs] })
  const elsewhere = await create("schools")
  await create("teacher_schools", { teacher_id: teacher.id, school_id: elsewhere.id, primary: false })
  await setMaterials(teacher, elsewhere, [french])

  await give("Sa classe", inDays(1), { to: theirs })
  await give("Sa matière", inDays(1), { material: maths })
  await give("Enseignée ailleurs", inDays(1), { material: french })
  await give("À lui", inDays(1))
  expect(await titles()).toEqual(["À lui"])
})

test("EPM-16, EPM-17 : ses matières ; une matière retirée sort son devoir, qui reste actif", async () => {
  const { school, svt, teacher, followUps, give, titles } = await setup()
  const maths = await createMaterial("Mathématiques")
  await setMaterials(teacher, school, [svt, maths])
  const { id } = await give("Équations", inDays(1), { material: maths })
  await give("Photosynthèse", inDays(2))
  expect(await titles()).toEqual(["Équations", "Photosynthèse"])
  expect((await followUps())[0]?.materialName).toBe("Mathématiques")

  await setMaterials(teacher, school, [svt])
  expect(await titles()).toEqual(["Photosynthèse"])
  const row = db().selectFrom("classroom_assignments").where("id", "=", id).select("status")
  expect(await row.executeTakeFirst()).toEqual({ status: "active" })
})
