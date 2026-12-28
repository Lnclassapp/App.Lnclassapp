import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { TeacherGettingStartedQuery } from "#server/infrastructure/classroom/queries/teacher-getting-started-query.ts"
import { leave, queriesOf } from "../../assessment/queries/support.ts"
import { createStudent, lessonWide } from "../../catalog/queries/support.ts"
import { assign, createCourse, databaseAt, declare, join, logEvent, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-12-09T12:00:00Z")

const TODAY = "2026-12-09"

async function setup() {
  const school = await create("schools")
  const classroom = (name: string, given: object = {}) =>
    create("classrooms", { school_id: school.id, name, school_year: "2026-2027", ...given })
  const first = await classroom("Tle D 1")
  const teacher = await teacherOf({ school, classrooms: [first] })
  const facts = ({ id } = teacher) => new TeacherGettingStartedQuery().call({ teacherId: id, schoolId: school.id, today: TODAY })
  const log = (name: string, { id } = teacher, role = "teacher", inside = first) =>
    logEvent(name, { on: TODAY, user_id: id, role, school_id: school.id, classroom_id: inside.id })
  return { school, classroom, first, teacher, facts, log }
}

test("un enseignant qui vient d'arriver : une classe, rien d'autre", async () => {
  const { first, facts } = await setup()
  expect(await facts()).toEqual({
    classrooms: 1,
    linkShared: false,
    students: 0,
    firstAssignment: false,
    activeClass: false,
    firstClassroomPublicId: first.public_id,
  })
})

test("sans classe : rien, et aucune classe à partager", async () => {
  const { school, facts } = await setup()
  expect(await facts(await teacherOf({ school }))).toMatchObject({
    classrooms: 0,
    students: 0,
    firstClassroomPublicId: null,
    activeClass: false,
  })
})

test("seules comptent les classes actives de l'établissement et de l'année", async () => {
  const { classroom, teacher, facts } = await setup()
  const elsewhere = await create("classrooms")
  await declare(
    teacher,
    await classroom("Tle D 2", { school_year: "2000-2001" }),
    await classroom("Tle D 3", { status: "archived" }),
    elsewhere,
  )
  expect((await facts()).classrooms).toBe(1)
})

test("le lien est partagé par son propre class_link_shared, pas par celui d'un autre", async () => {
  const { school, facts, log } = await setup()
  await log("class_link_shared", await teacherOf({ school }))
  expect((await facts()).linkShared).toBe(false)
  await log("class_link_shared")
  expect((await facts()).linkShared).toBe(true)
})

test("les élèves : présents distincts de toutes les classes ; ni parti, ni anonymisé", async () => {
  const { classroom, first, teacher, facts } = await setup()
  const second = await classroom("Tle D 2")
  await declare(teacher, second)
  const pupils = []
  for (const given of [{}, {}, {}, { anonymized_at: new Date() }]) pupils.push(await createStudent(given))
  const [shared, other, gone, anonymized] = pupils.map(({ id }) => id) as [number, number, number, number]
  for (const id of [shared, gone, anonymized]) await join(first.id, id)
  for (const id of [shared, other]) await join(second.id, id)
  await leave(gone)

  expect((await facts()).students).toBe(2)
})

test("premier devoir : l'événement assignment_created, ou un devoir donné avant qu'il existe", async () => {
  const { first, teacher, facts, log } = await setup()
  await log("assignment_created")
  expect((await facts()).firstAssignment).toBe(true)
  await db().deleteFrom("analytics_events").execute()
  expect((await facts()).firstAssignment).toBe(false)

  await assign(first, await lessonWide(await createCourse()), { assigned_by_id: teacher.id })
  expect((await facts()).firstAssignment).toBe(true)
})

test("classe active : cinq élèves distincts ont terminé un exercice dans la même classe, ni quatre, ni cinq sur deux classes", async () => {
  const { classroom, teacher, facts, log } = await setup()
  const second = await classroom("Tle D 2")
  await declare(teacher, second)
  const finish = (student: { id: number }, inside?: typeof second) =>
    log("exercise_completed", student as typeof teacher, "student", inside)
  const last = await createStudent()
  const first = await createStudent()
  for (const pupil of [first, first, await createStudent(), await createStudent(), await createStudent()]) await finish(pupil)
  await finish(last, second)
  expect((await facts()).activeClass).toBe(false)

  await finish(last)
  expect((await facts()).activeClass).toBe(true)
})

test("cinq requêtes au plus", async () => {
  const { facts } = await setup()
  expect((await queriesOf(facts)).statements.length).toBeLessThanOrEqual(5)
})
