import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

/** Octobre 2026, l'heure d'Abidjan (UTC). */
const october = (day: number, hour = 10, minute = 0) => new Date(Date.UTC(2026, 9, day, hour, minute))
const DUE_ON = "2026-10-08"

async function setup() {
  const school = await create("schools")
  const classroom = await create("classrooms", { school_id: school.id, name: "3ème B" })
  const svt = await create("materials", { name: "SVT", category: "science" })
  const course = await create("courses", { material_id: svt.id })
  const essential = await create("essentials", { course_id: course.id })
  let position = 0
  const newExercise = (attributes: object = {}) =>
    create("exercises", { course_id: course.id, essential_id: essential.id, status: "published", position: ++position, ...attributes })
  const questions = async (exerciseId: number, count: number) => {
    for (let rank = 1; rank <= count; rank++) await create("questions", { exercise_id: exerciseId, position: rank })
  }
  const exercise = await newExercise({ title: "La méiose" })
  await questions(exercise.id, 4)
  const assign = (exerciseId: number, attributes: object = {}) =>
    create("classroom_assignments", { classroom_id: classroom.id, assignable_type: "Exercise", assignable_id: exerciseId, ...attributes })
  const assignment = await assign(exercise.id, { due_on: DUE_ON, assigned_at: october(5, 9) })
  const student = async (first_name = "Awa", last_name = "Koné", classroomId = classroom.id) => {
    const user = await create("users", { first_name, last_name })
    await create("classroom_students", { classroom_id: classroomId, student_id: user.id, primary: true })
    return user
  }
  const gap = async (studentId: number) => (await create("knowledge_gaps", { student_id: studentId, essential_id: essential.id })).id
  const handIn = async (studentId: number, at: Date, attributes: object = {}) =>
    create("exercise_sessions", {
      student_id: studentId,
      exercise_id: assignment.assignable_id,
      classroom_assignment_id: assignment.id,
      status: "completed",
      score_percent: 100,
      started_at: at,
      completed_at: at,
      ...attributes,
    })
  const followUp = async (publicId = assignment.public_id) => {
    const row = await new AssignmentFollowUpQuery().call({ classroomPublicId: classroom.public_id, publicId })
    if (!row) throw new Error("suivi introuvable")
    return row
  }
  return { school, classroom, course, exercise, newExercise, questions, assign, assignment, student, gap, handIn, followUp }
}

async function countQueries(read: () => Promise<unknown>): Promise<number> {
  const query = vi.spyOn(pg.Client.prototype, "query")
  await read()
  const count = query.mock.calls.length
  query.mockRestore()
  return count
}

describe("AssignmentFollowUpQuery", () => {
  it(
    "le précontrôle enseignant ne trouve qu'une assignation active de la classe demandée ; une autre matière : null",
    inRollback(async () => {
      const { classroom, course, assignment } = await setup()
      const query = new AssignmentFollowUpQuery()
      const keys = { classroomPublicId: classroom.public_id, publicId: assignment.public_id }

      expect(await query.accessFields(keys)).toEqual({ id: assignment.id, materialId: course.material_id })
      expect(await query.accessFields({ ...keys, classroomPublicId: (await create("classrooms")).public_id })).toBeNull()
      expect(await query.call({ ...keys, materialId: course.material_id + 1 })).toBeNull()
      expect((await query.call({ ...keys, materialId: course.material_id }))?.publicId).toBe(assignment.public_id)
    }),
  )

  it(
    "l'en-tête : exercice, matière (nom court et slug), nombre de questions, échéance et date d'assignation",
    inRollback(async () => {
      const { exercise, assignment, newExercise, questions, assign, followUp } = await setup()
      expect(await followUp()).toMatchObject({
        id: assignment.id,
        publicId: assignment.public_id,
        exercisePublicId: exercise.public_id,
        exerciseTitle: "La méiose",
        materialName: "SVT",
        materialCategory: "science",
        dueOn: DUE_ON,
        assignedOn: "2026-10-05",
        questionCount: 4,
      })

      const maths = await create("materials", { name: "Mathématiques", slug: "mathematiques-suivi", shortname: "Maths" })
      const other = await newExercise({ course_id: (await create("courses", { material_id: maths.id })).id, essential_id: null })
      await questions(other.id, 10)
      expect(await followUp((await assign(other.id)).public_id)).toMatchObject({
        materialShortname: "Maths",
        materialSlug: "mathematiques-suivi",
        questionCount: 10,
      })
    }),
  )

  it(
    "rendu le jour même : à l'heure ; le lendemain : en retard ; personne : « pas encore fait »",
    inRollback(async () => {
      const { student, handIn, followUp } = await setup()
      const late = await student("Koffi", "Yao")
      await student("Jean", "Kouassi")
      await handIn((await student("Awa", "Bamba")).id, october(8, 23, 30))
      await handIn(late.id, october(9, 0, 10))

      const row = await followUp()
      expect(row.counts).toEqual({ done: 2, late: 1, pending: 1 })
      expect(row.lateStudents).toEqual([{ publicId: late.public_id, displayName: "Koffi Yao", doneOn: "2026-10-09" }])
    }),
  )

  it(
    "la première copie rendue décide : refait après un retard, reste en retard ; refait après l'heure, reste à l'heure",
    inRollback(async () => {
      const { student, handIn, followUp } = await setup()
      const [late, onTime] = [await student("Koffi", "Yao"), await student("Awa", "Bamba")]
      for (const day of [9, 10]) await handIn(late.id, october(day))
      for (const day of [7, 12]) await handIn(onTime.id, october(day))

      const row = await followUp()
      expect(row.counts).toEqual({ done: 2, late: 1, pending: 0 })
      expect(row.lateStudents.map((one) => [one.displayName, one.doneOn])).toEqual([["Koffi Yao", "2026-10-09"]])
    }),
  )

  it(
    "une copie commencée, ou terminée hors de l'assignation, ne compte pas",
    inRollback(async () => {
      const { student, exercise, assignment, handIn, followUp } = await setup()
      const { id } = await student()
      await create("exercise_sessions", { student_id: id, exercise_id: exercise.id, classroom_assignment_id: assignment.id })
      await handIn(id, october(9), { classroom_assignment_id: null })

      const row = await followUp()
      expect(row.counts).toEqual({ done: 0, late: 0, pending: 1 })
      expect([row.lateStudents, row.copies]).toEqual([[], []])
    }),
  )

  it(
    "ADR-0079 : une remédiation sur l'assignation, c'est faire l'exercice, en retard après l'échéance",
    inRollback(async () => {
      const { student, gap, handIn, followUp } = await setup()
      const [late, onTime, jean] = [await student("Koffi", "Yao"), await student("Awa", "Bamba"), await student("Jean", "Kouassi")]
      await handIn(late.id, october(9), { kind: "remediation", knowledge_gap_id: await gap(late.id) })
      await handIn(onTime.id, october(8), { kind: "remediation", knowledge_gap_id: await gap(onTime.id) })

      const row = await followUp()
      expect(row.counts).toEqual({ done: 2, late: 1, pending: 1 })
      expect(row.lateStudents).toEqual([{ publicId: late.public_id, displayName: "Koffi Yao", doneOn: "2026-10-09" }])
      expect(row.pendingStudents).toEqual([{ publicId: jean.public_id, displayName: "Jean Kouassi" }])
    }),
  )

  it(
    "la première copie décide, quel que soit son type : remédiation à l'heure, puis standard en retard : à l'heure",
    inRollback(async () => {
      const { student, gap, handIn, followUp } = await setup()
      const { id } = await student()
      await handIn(id, october(7), { kind: "remediation", knowledge_gap_id: await gap(id) })
      await handIn(id, october(10))

      const row = await followUp()
      expect(row.counts).toEqual({ done: 1, late: 0, pending: 0 })
      expect(row.lateStudents).toEqual([])
    }),
  )

  it(
    "un élève parti, anonymisé ou d'une autre classe n'est compté ni nommé nulle part",
    inRollback(async () => {
      const { school, student, handIn, followUp } = await setup()
      const [gone, anonymized] = [await student("Awa", "Parti"), await student("Awa", "Anonyme")]
      const { id: elsewhere } = await create("classrooms", { school_id: school.id })
      await student("Awa", "Ailleurs", elsewhere)
      for (const { id } of [gone, anonymized]) await handIn(id, october(9))
      await db()
        .updateTable("classroom_students")
        .set({ left_at: october(9) })
        .where("student_id", "=", gone.id)
        .execute()
      await db()
        .updateTable("users")
        .set({ anonymized_at: october(9) })
        .where("id", "=", anonymized.id)
        .execute()

      const row = await followUp()
      expect(row.counts).toEqual({ done: 0, late: 0, pending: 0 })
      expect([row.lateStudents, row.pendingStudents, row.copies]).toEqual([[], [], []])
    }),
  )

  it(
    "les retardataires par nom, puis prénom, avec la date de leur première copie rendue",
    inRollback(async () => {
      const { student, handIn, followUp } = await setup()
      await handIn((await student("Zoé", "Bamba")).id, october(9))
      await handIn((await student("Awa", "Bamba")).id, october(10))
      await handIn((await student("Koffi", "Achi")).id, october(11))

      expect((await followUp()).lateStudents.map((one) => [one.displayName, one.doneOn])).toEqual([
        ["Koffi Achi", "2026-10-11"],
        ["Awa Bamba", "2026-10-10"],
        ["Zoé Bamba", "2026-10-09"],
      ])
    }),
  )

  it(
    "ceux qui n'ont pas encore fait par nom, puis prénom, une copie seulement commencée comprise",
    inRollback(async () => {
      const { student, exercise, assignment, handIn, followUp } = await setup()
      const [zoe, awa, koffi] = [await student("Zoé", "Bamba"), await student("Awa", "Bamba"), await student("Koffi", "Achi")]
      const jean = await student("Jean", "Kouassi")
      await create("exercise_sessions", { student_id: jean.id, exercise_id: exercise.id, classroom_assignment_id: assignment.id })
      await handIn((await student("Fait", "Déjà")).id, october(7))

      const row = await followUp()
      expect(row.pendingStudents).toEqual([
        { publicId: koffi.public_id, displayName: "Koffi Achi" },
        { publicId: awa.public_id, displayName: "Awa Bamba" },
        { publicId: zoe.public_id, displayName: "Zoé Bamba" },
        { publicId: jean.public_id, displayName: "Jean Kouassi" },
      ])
      expect(row.counts.pending).toBe(4)
    }),
  )

  it(
    "tous l'ont fait : personne n'attend ; sur une autre assignation, le même élève attend",
    inRollback(async () => {
      const { student, newExercise, assign, handIn, followUp } = await setup()
      await handIn((await student("Awa", "Fait")).id, october(7))
      const other = await assign((await newExercise()).id)

      expect((await followUp()).pendingStudents).toEqual([])
      expect((await followUp(other.public_id)).pendingStudents.map((one) => one.displayName)).toEqual(["Awa Fait"])
    }),
  )

  it(
    "sans échéance, rien n'est en retard",
    inRollback(async () => {
      const { student, newExercise, assign, handIn, followUp } = await setup()
      const undated = await assign((await newExercise()).id)
      await handIn((await student()).id, october(30), { classroom_assignment_id: undated.id, exercise_id: undated.assignable_id })
      await student()

      const row = await followUp(undated.public_id)
      expect(row.dueOn).toBeNull()
      expect(row.counts).toEqual({ done: 1, late: 0, pending: 1 })
      expect(row.lateStudents).toEqual([])
    }),
  )

  it(
    "une assignation archivée, d'une autre classe ou inconnue n'a pas de suivi",
    inRollback(async () => {
      const { school, classroom, newExercise, assign, assignment } = await setup()
      const archived = await assign((await newExercise()).id, { status: "archived", archived_at: october(9) })
      const other = await create("classrooms", { school_id: school.id })
      const call = (classroomPublicId: string, publicId: string) => new AssignmentFollowUpQuery().call({ classroomPublicId, publicId })

      expect(await call(classroom.public_id, archived.public_id)).toBeNull()
      expect(await call(other.public_id, assignment.public_id)).toBeNull()
      expect(await call(classroom.public_id, "inconnue")).toBeNull()
    }),
  )

  it(
    "counts : plusieurs assignations d'une classe en deux requêtes, zéro pour celle que personne n'a faite ; aucune : rien",
    inRollback(async () => {
      const { classroom, student, newExercise, assign, assignment, handIn } = await setup()
      const other = await assign((await newExercise()).id)
      for (let index = 0; index < 3; index++) await handIn((await student()).id, october(9))
      const counts = (assignmentIds: number[]) => AssignmentFollowUpQuery.counts({ classroomId: classroom.id, assignmentIds })

      expect(await counts([assignment.id, other.id])).toEqual(
        new Map([
          [assignment.id, { done: 3, late: 3, pending: 0 }],
          [other.id, { done: 0, late: 0, pending: 3 }],
        ]),
      )
      expect(await counts([])).toEqual(new Map())
      expect(await countQueries(() => counts([assignment.id, other.id]))).toBe(2)
    }),
  )

  it(
    "le suivi se lit en un nombre fixe de requêtes, quel que soit le nombre d'élèves",
    inRollback(async () => {
      const { student, handIn, followUp } = await setup()
      await handIn((await student()).id, october(9))
      const few = await countQueries(followUp)
      for (let index = 0; index < 5; index++) await handIn((await student()).id, october(9 + (index % 2)))
      for (let index = 0; index < 3; index++) await student()

      expect(await countQueries(() => followUp())).toBe(few)
      expect((await followUp()).counts.late).toBe(6)
    }),
  )

  it(
    "CA-16 : un exercice fait seul, même celui de l'assignation, ne change aucun compte",
    inRollback(async () => {
      const { exercise, newExercise, student, handIn, followUp } = await setup()
      const [done, alone] = [await student(), await student()]
      await handIn(done.id, october(7))
      const second = await newExercise()
      for (const { id } of [alone, done]) {
        for (const exercise_id of [exercise.id, second.id]) await handIn(id, october(7, 11), { exercise_id, classroom_assignment_id: null })
      }

      const row = await followUp()
      expect(row.counts).toEqual({ done: 1, late: 0, pending: 1 })
      expect(row.copies.map((copy) => copy.copiesCount)).toEqual([1])
    }),
  )

  it(
    "CA-24 : la note de la première copie, la meilleure et le nombre de copies, par nom",
    inRollback(async () => {
      const { student, handIn, followUp } = await setup()
      const [yao, bamba] = [await student("Koffi", "Yao"), await student("Awa", "Bamba")]
      await handIn(yao.id, october(9), { score_percent: 90 })
      await handIn(yao.id, october(7), { score_percent: 40 })
      await handIn(bamba.id, october(7), { score_percent: 60 })

      expect((await followUp()).copies).toEqual([
        { publicId: bamba.public_id, displayName: "Awa Bamba", firstScore: 60, bestScore: 60, copiesCount: 1 },
        { publicId: yao.public_id, displayName: "Koffi Yao", firstScore: 40, bestScore: 90, copiesCount: 2 },
      ])
    }),
  )

  it(
    "le suivi d'un exercice de toute la leçon, sans notion",
    inRollback(async () => {
      const { newExercise, assign, followUp } = await setup()
      const wide = await newExercise({ essential_id: null, title: "Bilan de la leçon" })
      expect(await followUp((await assign(wide.id)).public_id)).toMatchObject({ exerciseTitle: "Bilan de la leçon", materialName: "SVT" })
    }),
  )
})
