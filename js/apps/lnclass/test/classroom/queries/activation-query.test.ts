import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { type ActivationHome, ActivationQuery } from "#server/infrastructure/classroom/queries/activation-query.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const query = new ActivationQuery()
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000)
type Exercise = { id: number; public_id: string; title: string }

async function setup() {
  const level = await create("levels", { name: "3e" })
  const classroom = await create("classrooms", { level_id: level.id })
  const maths = await create("materials", { name: "Mathématiques" })
  const pc = await create("materials", { name: "Physique-Chimie" })
  const course = (materialId: number, name: string, attributes: object = {}) =>
    create("courses", { level_id: level.id, material_id: materialId, name, subtitle: "Leçon 1", status: "published", ...attributes })
  const angles = await course(maths.id, "Les angles")
  const circuits = await course(pc.id, "Les circuits")
  const exercise = (courseId: number, title: string, position: number) =>
    create("exercises", { course_id: courseId, title, position, status: "published" })
  const first = await exercise(angles.id, "Mesurer un angle", 1)
  const second = await exercise(angles.id, "Angles opposés", 2)
  const physics = await exercise(circuits.id, "Le circuit simple", 1)

  const student = async (joined_via = "standard", classroomId = classroom.id) =>
    (await create("classroom_students", { classroom_id: classroomId, primary: true, joined_via })).student_id
  const copy = (studentId: number, { id }: { id: number }, attributes: object = {}) =>
    create("exercise_sessions", { student_id: studentId, exercise_id: id, started_at: ago(0), ...attributes })
  const finish = (studentId: number, exercise: { id: number }, score_percent: number) =>
    copy(studentId, exercise, { status: "completed", score_percent, completed_at: ago(0) })
  // Ce que l'accueil (StudentHomeQuery) donne : les devoirs ouverts, dans l'ordre de « À faire », et les matières, dans celui du programme.
  const home = (...assigned: [Exercise, { completedCount?: number; startedSessionPublicId?: string }?][]): ActivationHome => ({
    subjects: [maths, pc].map(({ slug, name }) => ({ slug, name })),
    assignedExercises: assigned.map(([{ public_id, title }, state]) => ({
      publicId: public_id,
      title,
      materialName: "Physique-Chimie",
      completedCount: 0,
      startedSessionPublicId: null,
      ...state,
    })),
  })
  const call = (studentId: number, given = home()) => query.call({ studentId, home: given })
  return { maths, angles, circuits, course, exercise, first, second, physics, student, copy, finish, home, call }
}

describe("ActivationQuery", () => {
  it(
    "CA-14 : une copie rendue compte, quelle que soit la note ; commencée ou abandonnée, non",
    inRollback(async () => {
      const { student, copy, finish, first, second, physics } = await setup()
      const studentId = await student()
      await copy(studentId, first, { status: "abandoned" })
      await copy(studentId, second, { answered_count: 1 })
      expect(await query.submittedCopy({ studentId })).toBe(false)

      await finish(studentId, physics, 0)
      expect(await query.submittedCopy({ studentId })).toBe(true)
    }),
  )

  it(
    "CA-1 : aucune copie : le premier exercice de la première matière, dans l'ordre du programme, à commencer",
    inRollback(async () => {
      const { student, call, first } = await setup()
      expect(await call(await student())).toEqual({
        kind: "start",
        exercisePublicId: first.public_id,
        title: "Mesurer un angle",
        lessonName: "Les angles",
        materialName: "Mathématiques",
        sessionPublicId: null,
        resumeNumber: null,
        assigned: false,
      })
    }),
  )

  it(
    "CA-2 : la copie en cours la plus récente de son niveau reprend à la question qui suit ses réponses",
    inRollback(async () => {
      const { student, copy, call, first, physics } = await setup()
      const studentId = await student()
      const recent = await copy(studentId, physics, { started_at: ago(1), answered_count: 1 })
      await copy(studentId, first, { started_at: ago(48), answered_count: 1 })

      const row = {
        kind: "resume",
        exercisePublicId: physics.public_id,
        title: "Le circuit simple",
        lessonName: "Les circuits",
        materialName: "Physique-Chimie",
        sessionPublicId: recent.public_id,
        resumeNumber: 2,
        assigned: false,
      }
      expect(await call(studentId)).toEqual(row)
      expect(await query.resume({ studentId })).toEqual(row)
    }),
  )

  it(
    "CA-2 : ni la copie d'un autre niveau, ni celle d'un exercice non publié ou archivé, ou d'une leçon non publiée, n'est reprise",
    inRollback(async () => {
      const { maths, angles, circuits, course, exercise, student, copy, call, first, second, physics } = await setup()
      const studentId = await student()
      const other = await course(maths.id, "Autre niveau", { level_id: (await create("levels")).id })
      await copy(studentId, await exercise(other.id, "Ailleurs", 1))
      const draft = await exercise(angles.id, "Brouillon", 3)
      await copy(studentId, draft)
      await db().updateTable("exercises").set({ status: "draft" }).where("id", "=", draft.id).execute()
      expect(await call(studentId)).toMatchObject({ kind: "start", exercisePublicId: first.public_id })

      await copy(studentId, second)
      await db()
        .updateTable("exercises")
        .set({ archived_at: ago(0) })
        .where("id", "=", second.id)
        .execute()
      await copy(studentId, physics)
      await db().updateTable("courses").set({ status: "draft" }).where("id", "=", circuits.id).execute()
      expect(await query.resume({ studentId })).toBeNull()
    }),
  )

  it(
    "CA-3 : amené par le lien ou le code de sa classe, un devoir ouvert est proposé, « Donné par ta classe »",
    inRollback(async () => {
      const { student, call, home, physics } = await setup()
      for (const via of ["link", "code"]) {
        expect(await call(await student(via), home([physics])), via).toEqual({
          kind: "start",
          exercisePublicId: physics.public_id,
          title: "Le circuit simple",
          lessonName: null,
          materialName: "Physique-Chimie",
          sessionPublicId: null,
          resumeNumber: null,
          assigned: true,
        })
      }
    }),
  )

  it(
    "CA-3, CA-4 : devoir déjà fait, ou élève venu seul par la liste : le programme",
    inRollback(async () => {
      const { student, finish, call, home, first, physics } = await setup()
      const brought = await student("code")
      await finish(brought, physics, 20)
      const program = { exercisePublicId: first.public_id, assigned: false }

      expect(await call(brought, home([physics, { completedCount: 1 }]))).toMatchObject(program)
      expect(await call(await student(), home([physics]))).toMatchObject(program)
    }),
  )

  it(
    "CA-3 : le premier devoir dans l'ordre de « À faire » ; un devoir déjà commencé est laissé à la reprise",
    inRollback(async () => {
      const { student, call, home, second, physics } = await setup()
      const studentId = await student("link")
      expect((await call(studentId, home([physics], [second])))?.exercisePublicId).toBe(physics.public_id)
      expect(await call(studentId, home([physics, { startedSessionPublicId: "x" }], [second]))).toMatchObject({
        exercisePublicId: second.public_id,
        assigned: true,
      })
    }),
  )

  it(
    "CA-5 : une copie rendue à 10/20 arrondi active l'élève : plus de carte, plus de reprise",
    inRollback(async () => {
      const { student, copy, finish, call, first, second } = await setup()
      const studentId = await student()
      await finish(studentId, first, 48)
      await copy(studentId, second)

      expect(await query.isActivated({ studentId })).toBe(true)
      expect(await call(studentId)).toBeNull()
      expect(await query.resumeSessionPublicId({ studentId })).toBeNull()
    }),
  )

  it(
    "CA-6 : que des copies sous 10/20 : pas activé ; l'exercice qui suit le dernier terminé",
    inRollback(async () => {
      const { student, finish, call, first, second } = await setup()
      const studentId = await student()
      await finish(studentId, first, 47)
      expect(await query.isActivated({ studentId })).toBe(false)
      expect((await call(studentId))?.exercisePublicId).toBe(second.public_id)
    }),
  )

  it(
    "CA-6 : la copie en cours est celle de la carte ; sans copie en cours, rien à reprendre",
    inRollback(async () => {
      const { student, copy, second } = await setup()
      const studentId = await student()
      expect(await query.resumeSessionPublicId({ studentId })).toBeNull()
      const { public_id } = await copy(studentId, second)
      expect(await query.resumeSessionPublicId({ studentId })).toBe(public_id)
    }),
  )

  it(
    "CA-7 : un niveau sans exercice publié n'a pas de carte ; une matière sans exercice est sautée",
    inRollback(async () => {
      const { maths, angles, course, student, call, physics } = await setup()
      const empty = await create("classrooms")
      await course(maths.id, "Leçon sans exercice", { level_id: empty.level_id })
      expect(await call(await student("standard", empty.id))).toBeNull()

      await db().updateTable("exercises").set({ status: "draft" }).where("course_id", "=", angles.id).execute()
      expect((await call(await student()))?.exercisePublicId).toBe(physics.public_id)
    }),
  )
})
