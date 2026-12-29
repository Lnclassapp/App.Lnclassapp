import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { beforeAll, describe, expect, it } from "vitest"
import type { ExerciseModel } from "#contracts/assessment/exercises.ts"
import type { AssignmentFollowUpModel } from "#contracts/classroom/assignment-follow-ups.ts"
import type { StudentFileModel } from "#contracts/classroom/classroom-students.ts"
import type { StudentClassroomModel } from "#contracts/classroom/student-classrooms.ts"
import copies from "#server/api/assessment/exercise-copies.routes.ts"
import exercises from "#server/api/assessment/exercises.routes.ts"
import followUps from "#server/api/classroom/assignment-follow-ups.routes.ts"
import students from "#server/api/classroom/classroom-students.routes.ts"
import classroomOfStudent from "#server/api/classroom/student-classrooms.routes.ts"
import { assignment, session } from "../../../assessment/queries/support.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, testApp, withDatabase } from "../../../support/index.ts"
import { opened, pick, right, send, wrong } from "./copies-support.ts"

withDatabase()
beforeAll(() => testApp([exercises, copies, followUps, students, classroomOfStudent]))

const WRONG_EVERYWHERE = [false, false, false, false]
const ONE_RIGHT_ANSWER = [true]

const read = async <T>(client: Client, path: `/api/${string}`): Promise<T> => {
  const { status, json } = await client.get<T>(path)
  expect(status, path).toBe(200)
  return json
}

/** Un devoir de quatre questions ; handIn rend une copie avec la réponse, juste ou fausse, des premières questions seules. */
async function homework() {
  const { exercise, classroom, student, client } = await opened({ title: "Méiose" }, 4)
  const given = await assignment(classroom.id, exercise.id, { assignable_type: "Exercise" })
  const handIn = async (answers: boolean[]) => {
    const copy = await session(student.id, exercise.id, { classroom_assignment_id: given.id })
    const picked = answers.map((correct, index) => {
      const question = exercise.questions[index]
      if (!question) throw new Error("quatre questions attendues")
      return pick(copy, index + 1, question, correct ? right(question) : [wrong(question)])
    })
    expect((await send(client, copy, Object.assign({}, ...picked))).status).toBeLessThan(400)
    return copy
  }
  const course = await db().selectFrom("courses").where("id", "=", exercise.course_id).select("material_id").executeTakeFirstOrThrow()
  const teacher = await clientFor(
    await teacherOf({ school: { id: classroom.school_id }, materials: [{ id: course.material_id }], classrooms: [classroom] }),
  )
  const ofClassroom = `/api/classrooms/${classroom.public_id}` as const
  return {
    handIn,
    best: async () => (await read<ExerciseModel>(client, `/api/exercises/${exercise.public_id}`)).progress?.best,
    treated: async () => (await read<StudentClassroomModel>(client, "/api/students/classroom")).treatedExercises,
    followUp: () => read<AssignmentFollowUpModel>(teacher, `${ofClassroom}/assignments/${given.public_id}`),
    file: () => read<StudentFileModel>(teacher, `${ofClassroom}/students/${student.public_id}`),
  }
}

describe("une copie « À refaire » n'a pas de note : la meilleure note se lit sur les copies qui gagnent une médaille (UDR-0207)", () => {
  it(
    "0/20 Bronze, puis une seule réponse, juste : l'élève garde 0/20 Bronze, sur l'exercice et dans sa classe",
    inRollback(async () => {
      const { handIn, best, treated } = await homework()
      await handIn(WRONG_EVERYWHERE)
      const redo = await handIn(ONE_RIGHT_ANSWER)
      expect(await best()).toEqual({ gradeOn20: 0, level: "bronze" })
      expect(await treated()).toMatchObject([{ lastSessionPublicId: redo.public_id, bestScorePercent: 0, medal: "bronze" }])
    }),
  )

  it(
    "l'enseignant lit 0/20 Bronze, la copie qui a cette note, et aucun progrès",
    inRollback(async () => {
      const { handIn, followUp, file } = await homework()
      const graded = await handIn(WRONG_EVERYWHERE)
      await handIn(ONE_RIGHT_ANSWER)
      expect((await followUp()).students).toMatchObject([{ done: { gradeOn20: 0, badge: "bronze" } }])
      expect((await file()).assignments).toMatchObject([
        { gradeOn20: 0, medal: "bronze", trend: null, sessionsCount: 2, bestSessionPublicId: graded.public_id },
      ])
    }),
  )

  it(
    "rien que des copies « À refaire » : aucune note nulle part, et l'enseignant ouvre quand même la meilleure",
    inRollback(async () => {
      const { handIn, best, treated, followUp, file } = await homework()
      const redo = await handIn(ONE_RIGHT_ANSWER)
      await handIn([false])
      expect(await best()).toEqual({ gradeOn20: null, level: null })
      expect(await treated()).toMatchObject([{ bestScorePercent: null, medal: null }])
      expect((await followUp()).students).toMatchObject([{ done: { gradeOn20: null, badge: "none" } }])
      expect((await file()).assignments).toMatchObject([
        { gradeOn20: null, medal: null, trend: null, sessionsCount: 2, bestSessionPublicId: redo.public_id },
      ])
    }),
  )
})
