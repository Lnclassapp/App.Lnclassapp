import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { TeacherTodayQuery } from "#server/infrastructure/classroom/queries/teacher-today-query.ts"
import { attempt, done, leave, queriesOf, student } from "../../assessment/queries/support.ts"
import { createClassroom, createEssential, createLevel, createSeries, defined, exerciseOf } from "../../catalog/queries/support.ts"
import { assign, createCourse, createMaterial, databaseAt, declare, logEvent, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-12-09T12:00:00Z")

type Id = { id: number }
const TODAY = "2026-12-09"
const inDays = (days: number): CalendarDate => addDays(TODAY, days)

async function setup() {
  const school = await create("schools")
  const [svt, tle, series] = [await createMaterial("SVT"), await createLevel("Tle", 700), await createSeries("D")]
  const classroomOf = (name: string, given: object = {}) =>
    createClassroom({ school_id: school.id, level_id: tle.id, name, school_year: "2026-2027", ...given })
  const classroom = await classroomOf("Tle D 1", { series_id: series.id })
  const teacher = await teacherOf({ school, materials: [svt], classrooms: [classroom] })
  const essential = await createEssential(await createCourse({ material: svt, level: tle }))
  const pupils: Id[] = []
  for (let index = 0; index < 4; index++) pupils.push(await student(classroom.id))
  const facts = ({ id } = teacher as Id) => new TeacherTodayQuery().call({ teacherId: id, schoolId: school.id, today: TODAY })
  const fact = async () => {
    const [row, ...others] = await facts()
    expect(others).toEqual([])
    return defined(row)
  }
  const exercise = (given: object = {}) => exerciseOf(essential, given)
  const foreign = async () =>
    exerciseOf(await createEssential(await createCourse({ material: await createMaterial(), level: tle })), { title: "Autre matière" })
  const give = async (due: number, given: { to?: Id; exercise?: Id; status?: string } = {}) => {
    const { to = classroom, status = "active" } = given
    return assign(to, given.exercise ?? (await exercise({ title: `Devoir ${due}` })), { due_on: inDays(due), status })
  }
  const log = (name: string, properties: Record<string, unknown>, given: { by?: Id; days?: number } = {}) =>
    logEvent(name, {
      on: inDays(given.days ?? 0),
      user_id: (given.by ?? teacher).id,
      role: "teacher",
      school_id: school.id,
      classroom_id: classroom.id,
      properties,
    })
  return { school, tle, classroomOf, classroom, teacher, pupils, facts, fact, exercise, foreign, give, log }
}
const handIn = (pupil: Id | undefined, row: { id: number; assignable_id: number }, score = 100) =>
  done(defined(pupil).id, row.assignable_id, score, { classroom_assignment_id: row.id })

test("une classe : identité, slugs du catalogue, nom court du niveau, élèves présents", async () => {
  const { classroom, fact } = await setup()
  await leave((await student(classroom.id)).id)
  const anonymized = await create("users", { anonymized_at: new Date() })
  await create("classroom_students", { classroom_id: classroom.id, student_id: anonymized.id, primary: true })
  expect(await fact()).toEqual({
    publicId: classroom.public_id,
    name: "Tle D 1",
    levelShort: "Tle D",
    levelSlug: "tle",
    seriesSlug: "d",
    present: 4,
    activeAssignments: 0,
    lastAssignedOn: null,
    overdue: null,
    remediation: null,
  })
})

test("sans classe déclarée : rien, et aucune requête de plus que la première", async () => {
  const { school, facts } = await setup()
  const teacher = await teacherOf({ school })
  const { result, statements } = await queriesOf(() => facts(teacher))
  expect([result, statements.length]).toEqual([[], 1])
})

test("ses classes actives de l'établissement et de l'année ; jamais une classe où il n'est pas rattaché", async () => {
  const { teacher, classroomOf, give, facts } = await setup()
  const others = [
    await classroomOf("Tle D 2", { school_year: "2000-2001" }),
    await classroomOf("Tle D 3", { status: "archived" }),
    await classroomOf("Tle D 4", { school_id: (await create("schools")).id }),
  ]
  await declare(teacher, ...others)
  const unattached = await classroomOf("Tle D 9")
  await student(unattached.id)
  await give(-2, { to: unattached })
  expect((await facts()).map(({ name }) => name)).toEqual(["Tle D 1"])
})

test("échu : le plus ancien devoir que quelqu'un n'a pas rendu, et combien d'élèves", async () => {
  const { pupils, fact, give } = await setup()
  const [newer, older] = [await give(-1), await give(-5)]
  await handIn(pupils[0], older)
  await handIn(pupils[1], newer)
  expect((await fact()).overdue).toEqual({
    assignmentPublicId: older.public_id,
    title: "Devoir -5",
    dueOn: inDays(-5),
    missing: 3,
    remindedToday: false,
  })
})

test("échu : un devoir que tous ont rendu laisse la place au suivant", async () => {
  const { pupils, fact, give } = await setup()
  const [finished, later] = [await give(-5), await give(-2)]
  for (const pupil of pupils) await handIn(pupil, finished)
  expect((await fact()).overdue).toMatchObject({ assignmentPublicId: later.public_id, missing: 4 })
})

test("échu : rien si rien n'est passé ; la fenêtre est de 14 jours", async () => {
  const { fact, give } = await setup()
  for (const due of [0, 2, -15]) await give(due)
  expect((await fact()).overdue).toBeNull()
  await give(-14)
  expect((await fact()).overdue?.dueOn).toBe(inDays(-14))
})

test("un devoir d'une matière qu'il n'enseigne pas ici ne donne ni échu ni remédiation", async () => {
  const { fact, foreign, give } = await setup()
  await give(-2, { exercise: await foreign() })
  expect(await fact()).toMatchObject({ overdue: null, remediation: null })
})

test("échu : un élève parti ne manque pas ; un devoir retiré n'est pas lu", async () => {
  const { pupils, fact, give } = await setup()
  const row = await give(-1)
  for (const pupil of pupils.slice(0, 3)) await handIn(pupil, row)
  expect((await fact()).overdue?.missing).toBe(1)
  await leave(defined(pupils[3]).id)
  expect((await fact()).overdue).toBeNull()
  await give(-2, { status: "archived" })
  expect((await fact()).overdue).toBeNull()
})

test("échu : une relance d'aujourd'hui pour ce devoir, de n'importe qui, le marque ; ni celle d'hier, ni celle d'un autre devoir", async () => {
  const { school, fact, give, log } = await setup()
  const { id } = await give(-1)
  await log("reminder_sent", { assignment_id: id, count: 4 }, { days: -1 })
  await log("reminder_sent", { assignment_id: id + 1000, count: 4 })
  expect((await fact()).overdue?.remindedToday).toBe(false)
  await log("reminder_sent", { assignment_id: id, count: 4 }, { by: await teacherOf({ school }) })
  expect((await fact()).overdue?.remindedToday).toBe(true)
})

test("les devoirs actifs comptés ; la date du dernier devoir, quel que soit son état", async () => {
  const { fact, give } = await setup()
  await give(3, { status: "archived" })
  await give(-9)
  expect(await fact()).toMatchObject({ activeAssignments: 1, lastAssignedOn: inDays(2) })
})

test("remédiation : le devoir échu le plus récent, chaque question comptée sur la meilleure session de chaque présent", async () => {
  const { classroom, pupils, fact, give } = await setup()
  const [old, recent] = [await give(-6), await give(-2)]
  const questions = db().selectFrom("questions").where("exercise_id", "=", recent.assignable_id).orderBy("position").select("id")
  const [q1, q2] = (await questions.execute()).map(({ id }) => id) as [number, number]
  for (const pupil of pupils.slice(0, 3)) {
    const first = await handIn(pupil, recent, 40)
    for (const questionId of [q1, q2]) await attempt(first, { questionId, correct: false })
  }
  // Le deuxième essai est la meilleure session du premier élève : il remplace le premier.
  const better = await handIn(pupils[0], recent)
  await attempt(better, { questionId: q1 })
  await attempt(better, { questionId: q2, correct: false })
  const gone = await student(classroom.id)
  await leave(gone.id)
  await attempt(await handIn(gone, recent), { questionId: q1 })
  await handIn(pupils[3], old)

  expect((await fact()).remediation).toMatchObject({
    assignmentPublicId: recent.public_id,
    dueOn: inDays(-2),
    questions: [
      { number: 1, correct: 1, answered: 3 },
      { number: 2, correct: 0, answered: 3 },
    ],
  })
})

test("remédiation : aucune sans devoir échu ; une question sans réponse compte zéro", async () => {
  const { fact, give } = await setup()
  await give(1)
  expect((await fact()).remediation).toBeNull()
  await give(-1)
  expect((await fact()).remediation?.questions).toEqual([
    { number: 1, correct: 0, answered: 0 },
    { number: 2, correct: 0, answered: 0 },
  ])
})

test("remédiation : prête si la même notion a un autre exercice publié, jamais celui du devoir", async () => {
  const { fact, exercise, give } = await setup()
  await give(-1, { exercise: await exercise() })
  const ready = async () => (await fact()).remediation?.exercise
  expect(await ready()).toBe(false)
  await exercise({ status: "draft" })
  expect(await ready()).toBe(false)
  await exercise()
  expect(await ready()).toBe(true)
})

test("remédiation : le suivi ouvert par lui après l'échéance la marque, ni le jour même, ni par un autre, ni d'un autre devoir", async () => {
  const { school, fact, give, log } = await setup()
  const { id } = await give(-3)
  const viewed = (assignment_id: number, days: number, by?: Id) =>
    log("followup_viewed", { object: "assignment", assignment_id }, { days, ...(by ? { by } : {}) })
  await viewed(id, -3)
  await viewed(id, -1, await teacherOf({ school }))
  await viewed(id + 1000, -1)
  expect((await fact()).remediation?.viewedAfterDue).toBe(false)
  await viewed(id, -2)
  expect((await fact()).remediation?.viewedAfterDue).toBe(true)
})

test("une ligne par classe, par niveau puis nom ; un nombre fixe de requêtes", async () => {
  const { teacher, classroomOf, facts, give } = await setup()
  const sixth = await createLevel("6ème", 600)
  await give(-1)
  const one = await queriesOf(facts)
  for (let index = 1; index <= 5; index++) {
    const to = await classroomOf(`6ème ${index}`, { level_id: sixth.id })
    await declare(teacher, to)
    await student(to.id)
    await give(-index, { to })
  }
  const six = await queriesOf(facts)
  expect(six.result.map(({ levelShort, name }) => [levelShort, name])).toEqual([
    ...[1, 2, 3, 4, 5].map((index) => ["6e", `6ème ${index}`]),
    ["Tle D", "Tle D 1"],
  ])
  expect(six.statements.length).toBeLessThanOrEqual(14)
  expect(six.statements).toHaveLength(one.statements.length)
})
