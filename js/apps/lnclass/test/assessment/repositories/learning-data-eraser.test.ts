import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, test } from "vitest"
import { LearningDataEraser } from "#server/infrastructure/assessment/repositories/learning-data-eraser.ts"
import { count, exerciseWith, gapRow, one, sessionRow } from "./support.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const AT = new Date("2026-09-25T10:00:00Z")
const eraser = new LearningDataEraser()

async function setup() {
  const [student, other] = [await create("users"), await create("users")]
  const exercise = await exerciseWith()
  return { student, other, exercise, essentialId: exercise.essential_id as number }
}

/** Un parcours complet : échec, lacune ouverte, remédiation réussie qui la résout et gagne un badge, puis une session en cours. */
async function learningPath(student_id: number, exercise: Awaited<ReturnType<typeof exerciseWith>>) {
  const pair = { student_id, exercise_id: exercise.id }
  const question_id = exercise.questions[0]?.id as number
  const failed = await sessionRow({ ...pair, status: "completed", score_percent: 0 })
  await create("question_attempts", { exercise_session_id: failed.id, question_id, correct: false, selected_answer_ids: [2] })
  const gap = await gapRow(student_id, exercise.essential_id as number, { source_session_id: failed.id })
  const remediation = await sessionRow({ ...pair, status: "completed", knowledge_gap_id: gap.id })
  await create("question_attempts", { exercise_session_id: remediation.id, question_id, correct: true, selected_answer_ids: [1] })
  await db()
    .updateTable("knowledge_gaps")
    .set({ status: "remediated", resolved_by_session_id: remediation.id, resolved_at: AT })
    .where("id", "=", gap.id)
    .execute()
  await create("exercise_badges", { ...pair, exercise_session_id: remediation.id, level: "gold" })
  await create("essential_reads", { student_id, essential_id: exercise.essential_id as number })
  await sessionRow({ student_id, exercise_id: (await exerciseWith()).id })
}

const rows = async (student_id: number) => {
  const sessions = await db().selectFrom("exercise_sessions").selectAll().where("student_id", "=", student_id).orderBy("id").execute()
  const ids = sessions.map(({ id }) => id)
  const attempts = ids.length
    ? await db().selectFrom("question_attempts").selectAll().where("exercise_session_id", "in", ids).orderBy("id").execute()
    : []
  const owned = (table: "exercise_badges" | "knowledge_gaps" | "essential_reads") =>
    db().selectFrom(table).selectAll().where("student_id", "=", student_id).orderBy("id").execute()
  return [sessions, attempts, await owned("exercise_badges"), await owned("knowledge_gaps"), await owned("essential_reads")]
}
const sizes = async (student_id: number) => (await rows(student_id)).map((it) => it.length)

test(
  "sessions, réponses, badges, lacunes et fiches ouvertes de l'élève sont effacés ; ceux d'un autre restent intacts (CA-16)",
  inRollback(async () => {
    const { student, other, exercise } = await setup()
    await learningPath(student.id, exercise)
    await learningPath(other.id, exercise)
    const others = await rows(other.id)
    expect(await sizes(student.id)).toEqual([3, 2, 1, 1, 1])

    expect(await eraser.eraseFor({ studentId: student.id })).toBe(true)

    expect(await sizes(student.id)).toEqual([0, 0, 0, 0, 0])
    expect(await rows(other.id)).toEqual(others)
    expect(await db().selectFrom("users").select("id").where("id", "=", student.id).execute()).toHaveLength(1)
  }),
)

test(
  "une lacune résolue par la session d'un autre élève ne bloque pas l'effacement, et cette session reste",
  inRollback(async () => {
    const { student, other, exercise, essentialId } = await setup()
    const rescuer = await sessionRow({ student_id: other.id, exercise_id: exercise.id, status: "completed" })
    const gap = await gapRow(student.id, essentialId, { status: "self_corrected", resolved_by_session_id: rescuer.id, resolved_at: AT })

    await eraser.eraseFor({ studentId: student.id })

    expect(await count("knowledge_gaps", { id: gap.id })).toBe(0)
    expect(await count("exercise_sessions", { id: rescuer.id })).toBe(1)
  }),
)

test(
  "la lacune d'un autre élève résolue par une session de l'élève perd seulement cette référence, et reste résolue",
  inRollback(async () => {
    const { student, other, exercise, essentialId } = await setup()
    const session = await sessionRow({ student_id: student.id, exercise_id: exercise.id, status: "completed" })
    const gap = await gapRow(other.id, essentialId, { status: "self_corrected", resolved_by_session_id: session.id, resolved_at: AT })

    await eraser.eraseFor({ studentId: student.id })

    expect(await count("exercise_sessions", { id: session.id })).toBe(0)
    expect(await one("knowledge_gaps", gap.id)).toEqual({ ...gap, resolved_by_session_id: null })
  }),
)

test(
  "un élève sans résultat : rien ne se passe",
  inRollback(async () => {
    const { student, other, exercise } = await setup()
    await learningPath(other.id, exercise)

    expect(await eraser.eraseFor({ studentId: student.id })).toBe(true)
    expect(await sizes(other.id)).toEqual([3, 2, 1, 1, 1])
  }),
)
