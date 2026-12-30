import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { StudentAssignedSheetsQuery } from "#server/infrastructure/classroom/queries/student-assigned-sheets-query.ts"
import { attempt, done, leave, student, update } from "../../assessment/queries/support.ts"
import {
  createClassroom,
  createEssential,
  createLevel,
  createQuestion,
  createSubject,
  defined,
  exerciseOf,
  lessonWide,
} from "../../catalog/queries/support.ts"
import { actorOf, ago, assign, createCourse, databaseAt, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

type Exercise = { id: number; public_id: string }
const query = new StudentAssignedSheetsQuery()

async function setup() {
  const level = await createLevel("3ème")
  const course = await createCourse({ name: "Thalès", level })
  const classroom = await createClassroom({ level_id: level.id, name: "3e 1" })
  const awa = await student(classroom.id)
  const thales = await createEssential(course, { name: "La propriété de Thalès", sheet: { remember: "Les rapports sont égaux." } })
  const pythagore = await createEssential(course, { name: "Pythagore" })
  let batches = 0
  /** Un envoi : les assignations d'un même batch_public_id, créées dans l'ordre des exercices. */
  const send = async (exercises: Exercise[], given: { to?: { id: number }; at?: Date; due?: (string | null)[] } = {}) => {
    const batch_public_id = `BATCH${String(++batches).padStart(9, "0")}`
    const rows = []
    for (const [index, exercise] of exercises.entries()) {
      const due_on = given.due?.[index] ?? null
      rows.push(await assign(given.to ?? classroom, exercise, { batch_public_id, due_on, assigned_at: given.at ?? new Date() }))
    }
    return rows
  }
  const one = () => exerciseOf(thales, { questions: 1 })
  const some = async (count: number) => {
    const exercises = []
    for (let index = 0; index < count; index++) exercises.push(await one())
    return exercises
  }
  const sheets = (user: { id: number } = awa) => query.call({ actor: actorOf(user) })
  const sole = async () => {
    const [sheet, ...others] = await sheets()
    expect(others).toEqual([])
    return defined(sheet)
  }
  const first = async (count = 1) => defined((await some(count))[0])
  return { one, level, course, classroom, awa, thales, pythagore, send, some, first, sheets, sole }
}

test("un envoi de 4 exercices : une feuille « devoirs », ses notions sans doublon, dans l'ordre de l'envoi", async () => {
  const { course, thales, pythagore, send, sole } = await setup()
  const exercises = [await exerciseOf(pythagore), await exerciseOf(thales), await exerciseOf(pythagore), await lessonWide(course)]
  await send(exercises, { at: new Date("2026-10-05T09:00:00Z") })

  const sheet = await sole()
  expect(sheet.kind).toBe("devoirs")
  expect(sheet.exercises.map(({ publicId, number }) => [publicId, number])).toEqual(
    exercises.map(({ public_id }, index) => [public_id, index + 1]),
  )
  expect(sheet.notions).toEqual(["Pythagore", "La propriété de Thalès", "Thalès"])
  expect(sheet.courses).toEqual(["Thalès"])
  expect(sheet.assignedOn).toBe("2026-10-05")
})

test("1 ou 2 exercices : « interros » ; 3 : « devoirs » ; la plus récente en haut", async () => {
  const { send, some, sheets } = await setup()
  for (const count of [1, 2, 3]) await send(await some(count), { at: ago(0, 4 - count) })
  expect((await sheets()).map(({ kind, exercises }) => [kind, exercises.length])).toEqual([
    ["devoirs", 3],
    ["interros", 2],
    ["interros", 1],
  ])
})

test("CA-14 : 2 exercices de la même notion portent son nom et son « À retenir » ; de notions différentes, aucun", async () => {
  const { thales, pythagore, send, some, sheets } = await setup()
  await send(await some(2), { at: ago(0, 1) })
  await send([await exerciseOf(thales), await exerciseOf(pythagore)], { at: ago(0, 2) })

  const [same, mixed] = await sheets()
  expect(same).toMatchObject({ notion: "La propriété de Thalès", remember: "Les rapports sont égaux." })
  expect(mixed).toMatchObject({ notion: null, remember: null, notions: ["La propriété de Thalès", "Pythagore"] })
})

test("une notion commune sans « À retenir » n'en porte pas", async () => {
  const { pythagore, send, sole } = await setup()
  await send([await exerciseOf(pythagore)])
  expect(await sole()).toMatchObject({ notion: "Pythagore", remember: null })
})

test("un exercice de toute la leçon n'a pas de notion commune : sa leçon est nommée", async () => {
  const { course, send, sole } = await setup()
  await send([await lessonWide(course)])
  expect(await sole()).toMatchObject({ notion: null, notions: ["Thalès"] })
})

test("un exercice assigné seul est un envoi d'un exercice ; la plus récente en haut", async () => {
  const { classroom, send, some, first, sheets } = await setup()
  const old = await assign(classroom, await first(), { assigned_at: ago(2) })
  const recent = await send(await some(3), { at: ago(0, 1) })
  const alone = await assign(classroom, await first(), { assigned_at: ago(0, 0.1) })
  expect((await sheets()).map(({ kind, handIns }) => [kind, [...handIns.values()]])).toEqual([
    ["interros", [alone.public_id]],
    ["devoirs", recent.map(({ public_id }) => public_id)],
    ["interros", [old.public_id]],
  ])
})

test("l'échéance de la feuille est la plus proche ; chaque exercice garde l'assignation à rendre", async () => {
  const { send, some, sole } = await setup()
  const exercises = await some(3)
  const rows = await send(exercises, { at: new Date("2026-10-05T09:00:00Z"), due: ["2026-10-09", null, "2026-10-07"] })
  const sheet = await sole()
  expect(sheet.dueOn).toBe("2026-10-07")
  expect([...sheet.handIns]).toEqual(exercises.map(({ public_id }, index) => [public_id, rows[index]?.public_id]))
})

test("CA-16, avant de rendre : aucune copie, aucune correction, même après une copie d'entraînement", async () => {
  const { awa, first, send, sole } = await setup()
  const exercise = await first()
  await send([exercise])
  await attempt(await done(awa.id, exercise.id, 100))

  const [shown] = (await sole()).exercises
  expect(shown).toMatchObject({ copy: null, due: false })
  expect(shown?.questions.map(({ verdict, response }) => [verdict, response])).toEqual([[null, null]])
  expect(shown?.questions.flatMap(({ choices }) => (choices ?? []).map(({ picked }) => picked))).toEqual([false, false, false, false])
})

test("avant de rendre, une question sans proposition (un calcul) reste sans proposition ni correction", async () => {
  const { thales, send, sole } = await setup()
  const exercise = await exerciseOf(thales, { questions: 0 })
  await createQuestion(exercise, "numeric", ["6"], { content: "Calcule MN." })
  await send([exercise])
  expect((await sole()).exercises[0]?.questions).toMatchObject([{ choices: null, verdict: null, response: null }])
})

test("après avoir rendu : la copie rendue, sa note et sa correction ; jamais la copie d'un autre", async () => {
  const { classroom, awa, first, send, sole } = await setup()
  const exercise = await first()
  const [row] = await send([exercise])
  const classroom_assignment_id = defined(row).id
  await done((await student(classroom.id)).id, exercise.id, 100, { classroom_assignment_id })
  expect((await sole()).exercises[0]?.copy).toBeNull()

  const handed = await done(awa.id, exercise.id, 100, { classroom_assignment_id })
  await attempt(handed)
  const [shown] = (await sole()).exercises
  expect(shown?.copy).toMatchObject({ sessionPublicId: handed.public_id, passed: true })
  expect(shown?.questions.map(({ verdict }) => verdict)).toEqual(["correct"])
})

test("un élève ne voit que l'envoi de sa classe", async () => {
  const { level, send, some, sheets } = await setup()
  await send(await some(3))
  const second = await createClassroom({ level_id: level.id, name: "3e 2" })
  const other = await student(second.id)
  const own = await send(await some(1), { to: second })
  expect((await sheets(other)).map(({ handIns }) => [...handIns.values()])).toEqual([[defined(own[0]).public_id]])
  expect((await sheets()).map(({ exercises }) => exercises.length)).toEqual([3])
})

test("rien pour un élève parti ou sans classe, sans acteur, ou pour un autre rôle", async () => {
  const { awa, send, some, sheets } = await setup()
  await send(await some(3))
  expect(await query.call({ actor: null })).toEqual([])
  expect(await query.call({ actor: actorOf(awa, "teacher") })).toEqual([])
  await leave(awa.id)
  expect(await sheets()).toEqual([])
  expect(await sheets(await student())).toEqual([])
})

test("ni l'assignation retirée, ni l'exercice archivé ou non publié ; un envoi vidé disparaît", async () => {
  const { one, send, sheets } = await setup()
  const [kept, withdrawn, archived, draft] = [await one(), await one(), await one(), await one()]
  const [, removed] = await send([kept, withdrawn])
  const by = (await create("users", { role: "teacher" })).id
  await update("classroom_assignments", defined(removed).id, { status: "archived", archived_at: new Date(), archived_by_id: by })
  await send([archived])
  await send([draft])
  await update("exercises", archived.id, { status: "archived", archived_at: new Date() })
  await update("exercises", draft.id, { status: "draft" })
  expect((await sheets()).map(({ exercises }) => exercises.map(({ publicId }) => publicId))).toEqual([[kept.public_id]])
})

test("ni un exercice d'une notion non publiée, ni d'un cours d'un autre niveau", async () => {
  const { course, send, sheets } = await setup()
  const hidden = await exerciseOf(await createEssential(course, { status: "draft" }))
  await send([hidden, await exerciseOf(await createEssential(await createCourse()))])
  expect(await sheets()).toEqual([])
})

test("sur deux leçons, les exercices assignés gardent copie, questions et numéro de l'envoi", async () => {
  const { level, course, awa, thales, send, sheets } = await setup()
  const functions = await createEssential(await createCourse({ name: "Fonctions", level }), { name: "Affine" })
  const [, picked, last] = [
    await exerciseOf(thales, { title: "T1", questions: 1 }),
    await exerciseOf(thales, { title: "T2", questions: 2 }),
    await exerciseOf(thales, { title: "T3", questions: 1 }),
  ]
  const subject_id = (await createSubject(course, "Sujet A", "Thalès")).id
  await lessonWide(course, { subject_id, title: "S1", questions: 1 })
  const onlySubject = await lessonWide(course, { subject_id, title: "S2", questions: 1 })
  const [f1, f2] = [await exerciseOf(functions, { title: "F1", questions: 1 }), await exerciseOf(functions, { title: "F2", questions: 1 })]
  await send([picked, onlySubject, f2], { at: ago(0, 2) })
  const [handed] = await send([last, f1], { at: ago(0, 1) })
  const copy = await done(awa.id, last.id, 100, { classroom_assignment_id: defined(handed).id })
  await attempt(copy)

  const [recent, older] = (await sheets()).map((sheet) => ({
    courses: sheet.courses,
    exercises: sheet.exercises.map((row) => [
      row.number,
      row.title,
      row.questions.map(({ number }) => number),
      row.copy?.sessionPublicId ?? null,
    ]),
  }))
  expect(recent).toEqual({
    courses: ["Thalès", "Fonctions"],
    exercises: [
      [1, "T3", [1], copy.public_id],
      [2, "F1", [1], null],
    ],
  })
  expect(older).toEqual({
    courses: ["Thalès", "Fonctions"],
    exercises: [
      [1, "T2", [1, 2], null],
      [2, "S2", [1], null],
      [3, "F2", [1], null],
    ],
  })
})

test("sheet(domId) choisit le devoir par son ancre, avec ses rangs ; jamais celui d'une autre classe", async () => {
  const { level, awa, send, some } = await setup()
  const other = await createClassroom({ level_id: level.id, name: "3e 2" })
  const old = await send(await some(3), { at: ago(0, 2) })
  const single = await send(await some(1), { at: ago(0, 1) })
  const recent = await send(await some(3), { at: ago(0, 0.5) })
  const foreign = await send(await some(1), { to: other })
  const ranks = async (rows: { batch_public_id: string | null }[]) => {
    const domId = `devoir-${defined(rows[0]?.batch_public_id).toLowerCase()}`
    const sheet = await query.sheet({ actor: actorOf(awa), domId })
    return sheet && [sheet.kind, sheet.number, sheet.position, sheet.total]
  }
  expect([await ranks(old), await ranks(single), await ranks(recent), await ranks(foreign)]).toEqual([
    ["devoirs", 2, 3, 3],
    ["interros", 1, 2, 3],
    ["devoirs", 1, 1, 3],
    null,
  ])
  expect(await query.sheet({ actor: actorOf(awa), domId: "devoir-inconnu" })).toBeNull()
})

test("nextOpen donne le suivant non rendu, sinon le premier non rendu, sinon rien", async () => {
  const { awa, send, some, sole } = await setup()
  const exercises = await some(3)
  const rows = await send(exercises)
  const handIn = (index: 0 | 1 | 2) => done(awa.id, defined(exercises[index]).id, 0, { classroom_assignment_id: defined(rows[index]).id })
  const nextAfter = async (index: 0 | 1 | 2) => (await sole()).nextOpen({ after: defined(exercises[index]).public_id })?.publicId ?? null

  await handIn(1)
  expect(await nextAfter(1)).toBe(defined(exercises[2]).public_id)
  await handIn(2)
  expect(await nextAfter(2)).toBe(defined(exercises[0]).public_id)
  await handIn(0)
  expect(await nextAfter(2)).toBeNull()
})
