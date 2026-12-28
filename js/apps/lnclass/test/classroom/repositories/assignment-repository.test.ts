import { db, sql, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { Assignable } from "@lnclass/domain/classroom/entities/assignable"
import type { NewAssignment } from "@lnclass/domain/classroom/ports/assignment-repository-port"
import type { Result } from "@lnclass/domain/shared/result"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import {
  at,
  type ClassroomRow,
  countOf,
  createAssignment,
  createCourse,
  createEssential,
  createExercise,
  createTeacher,
  type ExerciseRow,
  later,
  type UserRow,
} from "./support.ts"

const BATCH = "Ab3dEf5hJk7mNp"
const repository = new AssignmentRepository()

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

type World = {
  classroom: ClassroomRow
  teacher: UserRow
  course: Awaited<ReturnType<typeof createCourse>>
  essential: Awaited<ReturnType<typeof createEssential>>
  exercise: ExerciseRow
  other: (title?: string) => Promise<ExerciseRow>
  assignment: (exercise: ExerciseRow, changes?: { dueOn?: string; batchPublicId?: string }) => NewAssignment
}

const scenario = (run: (world: World) => Promise<void>) =>
  inRollback(async () => {
    const classroom = await create("classrooms")
    const teacher = await createTeacher()
    const course = await createCourse()
    const essential = await createEssential({ course_id: course.id })
    const other = (title = "B") => createExercise({ course_id: course.id, essential_id: essential.id, title })
    await run({
      classroom,
      teacher,
      course,
      essential,
      exercise: await other("Quiz mitose"),
      other,
      assignment: (exercise, { dueOn, batchPublicId } = {}) => ({
        classroomId: classroom.id,
        assignable: assignableOf(exercise),
        status: "active",
        assignedById: teacher.id,
        assignedAt: at,
        archivedAt: null,
        dueOn: dueOn ?? null,
        batchPublicId: batchPublicId ?? null,
      }),
    })
  })

const assignableOf = (exercise: ExerciseRow): Assignable =>
  new Assignable({ type: "Exercise", id: exercise.id, key: exercise.public_id, name: exercise.title })

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${result.code}`)
  return result.value
}

const created = async (assignment: NewAssignment) => unwrap(await repository.create({ assignment }))

const batchRows = () =>
  db().selectFrom("classroom_assignments").select("assignable_id").where("batch_public_id", "=", BATCH).orderBy("id").execute()

describe("create", () => {
  it(
    "assigne un exercice, puis le relit actif et par public_id",
    scenario(async ({ classroom, teacher, exercise, assignment }) => {
      const { id, publicId } = await created(assignment(exercise))

      expect(publicId).toHaveLength(14)
      expect((await repository.activeFor({ classroomId: classroom.id, assignable: assignableOf(exercise) }))?.id).toBe(id)
      const found = await repository.findByPublicId({ publicId })
      expect(found?.assignable).toMatchObject({ type: "Exercise", id: exercise.id, key: exercise.public_id, name: "Quiz mitose" })
      expect(found?.isActive).toBe(true)
      expect(found).toMatchObject({ assignedById: teacher.id, assignedAt: at })
    }),
  )

  it(
    "écrit et relit l'envoi, nul pour un exercice assigné seul",
    scenario(async ({ exercise, other, assignment }) => {
      const alone = await created(assignment(exercise))
      const batched = await created(assignment(await other(), { batchPublicId: BATCH }))

      expect((await repository.findByPublicId(alone))?.batchPublicId).toBeNull()
      expect((await repository.findByPublicId(batched))?.batchPublicId).toBe(BATCH)
    }),
  )

  it(
    "écrit l'échéance à la création et la relit ; sans échéance, elle reste nulle",
    scenario(async ({ classroom, exercise, other, assignment }) => {
      const dueOn = "2026-10-01"
      const dated = await created(assignment(exercise, { dueOn }))
      const undated = await created(assignment(await other()))

      expect(dated.dueOn).toBe(dueOn)
      expect((await repository.activeFor({ classroomId: classroom.id, assignable: assignableOf(exercise) }))?.dueOn).toBe(dueOn)
      expect((await repository.findByPublicId(dated))?.dueOn).toBe(dueOn)
      expect(undated.dueOn).toBeNull()
      expect((await repository.findByPublicId(undated))?.dueOn).toBeNull()
    }),
  )

  it(
    "déjà assigné et actif : conflict ; archivé, il se réassigne en nouvelle ligne",
    scenario(async ({ classroom, teacher, exercise, assignment }) => {
      const first = await created(assignment(exercise))

      expect(await repository.create({ assignment: assignment(exercise) })).toEqual({
        ok: false,
        code: "conflict",
        errors: { base: ["already_assigned"] },
      })
      await repository.archive({ id: first.id, archivedById: teacher.id, at })
      expect(await repository.activeFor({ classroomId: classroom.id, assignable: assignableOf(exercise) })).toBeNull()
      expect(await repository.findByPublicId(first)).toMatchObject({ status: "archived", archivedAt: at })
      expect((await repository.create({ assignment: assignment(exercise) })).ok).toBe(true)
    }),
  )

  it(
    "la base refuse une assignation de cours ou de fiche",
    scenario(async ({ classroom, teacher, course, essential }) => {
      for (const [assignable_type, assignable_id] of [
        ["Course", course.id],
        ["Essential", essential.id],
      ] as const) {
        const write = transaction(
          () => create("classroom_assignments", { classroom_id: classroom.id, assigned_by_id: teacher.id, assignable_type, assignable_id }),
          { requiresNew: true },
        )
        await expect(write).rejects.toMatchObject({ code: "23514" })
      }
    }),
  )

  it(
    "B-022 : une collision de public_id n'est pas « déjà assigné », elle monte",
    scenario(async ({ exercise, other, assignment }) => {
      const { publicId } = await created(assignment(exercise))
      await sql`
        CREATE FUNCTION take_public_id() RETURNS trigger LANGUAGE plpgsql AS
          $$ BEGIN NEW.public_id := ${sql.raw(`'${publicId}'`)}; RETURN NEW; END $$
      `.execute(db())
      await sql`CREATE TRIGGER take_public_id BEFORE INSERT ON classroom_assignments FOR EACH ROW EXECUTE FUNCTION take_public_id()`.execute(
        db(),
      )
      await expect(repository.create({ assignment: assignment(await other()) })).rejects.toMatchObject({
        constraint: "index_classroom_assignments_on_public_id",
      })
    }),
  )
})

describe("createBatch", () => {
  it(
    "crée une assignation par exercice, écrite par exercice croissant, rendue dans l'ordre demandé",
    scenario(async ({ exercise, other, assignment }) => {
      const exercises = [exercise, await other("B"), await other("C")].reverse()
      const batch = exercises.map((item) => assignment(item, { batchPublicId: BATCH }))

      const { created, skipped } = unwrap(await repository.createBatch({ assignments: batch }))

      expect(created.map((item) => item.assignable.key)).toEqual(exercises.map((item) => item.public_id))
      expect(created.map((item) => item.batchPublicId)).toEqual([BATCH, BATCH, BATCH])
      expect(skipped).toEqual([])
      expect((await batchRows()).map((row) => row.assignable_id)).toEqual(exercises.map((item) => item.id).sort((a, b) => a - b))
    }),
  )

  it(
    "un exercice déjà assigné est écarté et nommé, les autres partent",
    scenario(async ({ classroom, teacher, exercise, other, assignment }) => {
      const [second, third] = [await other("B"), await other("C")]
      await createAssignment(classroom, second, teacher)
      const batch = [exercise, second, third].map((item) => assignment(item, { batchPublicId: BATCH }))

      const { created, skipped } = unwrap(await repository.createBatch({ assignments: batch }))

      expect(created.map((item) => item.assignable.key)).toEqual([exercise.public_id, third.public_id])
      expect(skipped.map((item) => item.name)).toEqual(["B"])
      expect(await batchRows()).toHaveLength(2)
    }),
  )

  it(
    "tous déjà assignés : rien n'est créé",
    scenario(async ({ classroom, teacher, exercise, other, assignment }) => {
      const exercises = [exercise, await other("B")]
      for (const item of exercises) await createAssignment(classroom, item, teacher)

      const { created, skipped } = unwrap(
        await repository.createBatch({ assignments: exercises.map((item) => assignment(item, { batchPublicId: BATCH })) }),
      )

      expect(created).toEqual([])
      expect(skipped.map((item) => item.name)).toEqual(["Quiz mitose", "B"])
      expect(await batchRows()).toEqual([])
    }),
  )

  it(
    "un exercice disparu refuse le devoir, et tout l'envoi groupé (ADR-0136)",
    scenario(async ({ exercise, other, assignment }) => {
      const kept = await other()
      await db().deleteFrom("exercises").where("id", "=", exercise.id).execute()

      expect(await repository.create({ assignment: assignment(exercise) })).toMatchObject({ ok: false, code: "not_found" })
      // Dans les deux ordres : l'exercice présent est écrit avant, ou pas du tout.
      expect(await repository.createBatch({ assignments: [assignment(kept), assignment({ ...exercise, id: kept.id + 1000 })] })).toEqual({
        ok: false,
        code: "invalid",
        errors: { base: ["unknown_exercise"] },
      })
      expect(await countOf("classroom_assignments")).toBe(0)
    }),
  )
})

describe("archive", () => {
  it(
    "une assignation déjà archivée ne change pas",
    scenario(async ({ classroom, teacher, exercise }) => {
      const row = await createAssignment(classroom, exercise, teacher, { status: "archived" })
      await repository.archive({ id: row.id, archivedById: teacher.id, at: later(1) })
      expect((await repository.findByPublicId({ publicId: row.public_id }))?.archivedAt).toEqual(at)
    }),
  )

  it(
    "archiveAllByTeacherInSchool : ses devoirs actifs de cet établissement, rien d'autre (ADR-0071)",
    scenario(async ({ classroom, teacher, exercise, other }) => {
      const second = await other()
      const sameSchool = await create("classrooms", { school_id: classroom.school_id })
      const mine = [await createAssignment(classroom, second, teacher), await createAssignment(sameSchool, exercise, teacher)]
      const already = await createAssignment(classroom, await other(), teacher, { status: "archived" })
      const colleague = await createAssignment(classroom, exercise, await createTeacher())
      const elsewhere = await createAssignment(await create("classrooms"), second, teacher)
      const actor = await create("users", { role: "school_admin" })
      const input = { teacherId: teacher.id, schoolId: classroom.school_id, archivedById: actor.id, at: later(1) }

      expect(await repository.archiveAllByTeacherInSchool(input)).toBe(2)
      const rows = await db().selectFrom("classroom_assignments").selectAll().execute()
      const stateOf = (id: number) => {
        const row = rows.find((item) => item.id === id)
        return [row?.status, row?.archived_at, row?.archived_by_id]
      }
      for (const { id } of mine) expect(stateOf(id)).toEqual(["archived", later(1), actor.id])
      expect(stateOf(already.id)).toEqual(["archived", at, teacher.id])
      expect(stateOf(colleague.id)[0]).toBe("active")
      expect(stateOf(elsewhere.id)[0]).toBe("active")
      expect(await repository.archiveAllByTeacherInSchool(input)).toBe(0)
    }),
  )
})

describe("lecture", () => {
  it(
    "rien n'est actif ni trouvé pour une ressource jamais assignée ou un public_id inconnu",
    scenario(async ({ classroom, exercise }) => {
      expect(await repository.activeFor({ classroomId: classroom.id, assignable: assignableOf(exercise) })).toBeNull()
      expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
    }),
  )

  it(
    "résout un exercice publié, avec le niveau de son cours",
    scenario(async ({ course, exercise }) => {
      const resolved = await repository.resolveAssignable({ type: "Exercise", key: exercise.public_id })
      expect(resolved?.assignable).toMatchObject({ type: "Exercise", id: exercise.id, key: exercise.public_id, name: "Quiz mitose" })
      expect(resolved?.isReadable).toBe(true)
      expect(resolved?.courseLevel).toEqual({ levelId: course.level_id, seriesId: course.series_id })
    }),
  )

  it(
    "un brouillon, le sien, celui de sa fiche ou de son cours, le rend illisible",
    scenario(async ({ course }) => {
      const draft = { status: "draft", published_at: null }
      const draftCourse = await createCourse(draft)
      const inDraftEssential = await createExercise({
        course_id: course.id,
        essential_id: (await createEssential({ course_id: course.id, ...draft })).id,
      })
      const inDraftCourse = await createExercise({ course_id: draftCourse.id })
      const wideInDraftCourse = await createExercise({ course_id: draftCourse.id, essential_id: null })
      for (const { public_id: key } of [inDraftEssential, inDraftCourse, wideInDraftCourse]) {
        expect((await repository.resolveAssignable({ type: "Exercise", key }))?.parentsPublished).toBe(false)
      }
      const { public_id: key } = await createExercise(draft)
      expect(await repository.resolveAssignable({ type: "Exercise", key })).toMatchObject({ isReadable: false, parentsPublished: true })
    }),
  )

  it(
    "un exercice de toute la leçon se résout par sa leçon, sans notion (ADR-0113)",
    scenario(async ({ course }) => {
      const wide = await createExercise({ course_id: course.id, essential_id: null })
      const resolved = await repository.resolveAssignable({ type: "Exercise", key: wide.public_id })
      expect(resolved).toMatchObject({ parentsPublished: true, courseLevel: { levelId: course.level_id } })
      expect(resolved?.assignable.id).toBe(wide.id)
    }),
  )

  it(
    "une clé inconnue, un cours, une fiche ou un type hors liste ne résout rien",
    scenario(async ({ classroom, course, essential }) => {
      for (const [type, key] of [
        ["Exercise", "inconnue"],
        ["Course", course.slug],
        ["Essential", essential.slug],
        ["Classroom", classroom.public_id],
      ] as const) {
        expect(await repository.resolveAssignable({ type, key })).toBeNull()
      }
    }),
  )
})
