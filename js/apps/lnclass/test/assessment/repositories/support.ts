import { readFile } from "node:fs/promises"
import type { ExerciseSessionsTable, ExercisesTable, KnowledgeGapsTable, QuestionImagesTable } from "@lnclass/db"
import { db, transaction } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable, Selectable } from "kysely"
import { QuestionImageStore } from "#server/infrastructure/assessment/repositories/question-image-store.ts"

export type ExerciseRow = Selectable<ExercisesTable>
export type SessionRow = Selectable<ExerciseSessionsTable>

/** Un exercice publié sous une notion publiée, avec ses questions à choix ; la première des quatre propositions est la bonne. */
export async function exerciseWith(attributes: Partial<Insertable<ExercisesTable>> = {}, count = 2) {
  const essential_id = attributes.essential_id === undefined ? (await publishedEssential()).id : attributes.essential_id
  const essential = essential_id === null ? null : await one("essentials", essential_id)
  const course_id = attributes.course_id ?? essential?.course_id ?? (await create("courses", { status: "published" })).id
  const last = await db()
    .selectFrom("exercises")
    .select((eb) => eb.fn.max("position").as("position"))
    .where("course_id", "=", course_id)
    .executeTakeFirst()
  const position = (last?.position ?? 0) + 1
  const exercise = await create("exercises", { status: "published", position, ...attributes, essential_id, course_id })
  const questions = []
  for (let index = 1; index <= count; index++) {
    const question = await create("questions", {
      exercise_id: exercise.id,
      position: index,
      content: `<p>Question ${index}</p>`,
      question_type: "single_choice",
    })
    const answers = []
    for (let rank = 1; rank <= 4; rank++)
      answers.push(
        await create("answers", { question_id: question.id, position: rank, content: `Proposition ${rank}`, correct: rank === 1 }),
      )
    questions.push({ ...question, answers })
  }
  return { ...exercise, questions }
}

export async function publishedEssential(attributes: { course_id?: number; position?: number; status?: string } = {}) {
  const course_id = attributes.course_id ?? (await create("courses", { status: "published" })).id
  const last = await db()
    .selectFrom("essentials")
    .select((eb) => eb.fn.max("position").as("position"))
    .where("course_id", "=", course_id)
    .executeTakeFirst()
  return create("essentials", { status: "published", position: (last?.position ?? 0) + 1, ...attributes, course_id })
}

/** Une session terminée porte son score ; une lacune en fait une session de remédiation (ADR-0043). */
export async function sessionRow(
  attributes: Partial<Insertable<ExerciseSessionsTable>> & { student_id: number; exercise_id: number },
): Promise<SessionRow> {
  const completed = attributes.status === "completed"
  return create("exercise_sessions", {
    question_count: 2,
    kind: attributes.knowledge_gap_id ? "remediation" : "standard",
    score_percent: completed ? 100 : null,
    completed_at: completed ? new Date("2026-09-25T09:00:00Z") : null,
    ...attributes,
  })
}

export async function gapRow(
  student_id: number,
  essential_id: number,
  attributes: Partial<Insertable<KnowledgeGapsTable>> = {},
): Promise<Selectable<KnowledgeGapsTable>> {
  const source =
    attributes.source_session_id ??
    (await sessionRow({ student_id, exercise_id: (await exerciseWith({ essential_id })).id, status: "completed" })).id
  return create("knowledge_gaps", { status: "pending", ...attributes, student_id, essential_id, source_session_id: source })
}

/** Les octets d'une photo d'essai de l'application Rails. */
export const photo = async (name: string): Promise<Uint8Array> =>
  new Uint8Array(await readFile(new URL(`../../../../../../test/fixtures/files/photos/${name}`, import.meta.url)))

/** Une image envoyée par le vrai dépôt, puis ajustée : rattachée, ou plus ancienne. */
export async function questionImage(attributes: Partial<Insertable<QuestionImagesTable>> = {}, name = "photo.jpg") {
  const contentType = `image/${name.split(".").at(-1)?.replace("jpg", "jpeg")}`
  const { publicId } = await new QuestionImageStore().store({ data: await photo(name), contentType, width: 64, height: 48 })
  return db()
    .updateTable("question_images")
    .set({ alt: null, ...attributes })
    .where("public_id", "=", publicId)
    .returningAll()
    .executeTakeFirstOrThrow()
}

type Named = "essentials" | "exercises" | "exercise_sessions" | "knowledge_gaps" | "questions" | "question_attempts" | "question_images"

export const one = <T extends Named>(table: T, id: number) =>
  db()
    .selectFrom(table as Named)
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow() as Promise<Selectable<import("@lnclass/db").DB[T]>>

export async function count(
  table: Named | "essential_reads" | "exercise_badges" | "offline_pack_deliveries",
  where: Record<string, unknown> = {},
) {
  let query = db()
    .selectFrom(table as "essential_reads")
    .select((eb) => eb.fn.countAll<number>().as("total"))
  for (const [column, value] of Object.entries(where)) query = query.where(column as "id", "=", value as number)
  return (await query.executeTakeFirstOrThrow()).total
}

export const minutesBefore = (at: Date, minutes: number): Date => new Date(at.getTime() - minutes * 60_000)

/** Ouvre une transaction, joue `inside`, puis la garde ouverte jusqu'à `release`. */
export async function holding(inside: () => Promise<unknown>) {
  let release: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let entered: () => void = () => {}
  const ready = new Promise<void>((resolve) => {
    entered = resolve
  })
  const done = transaction(async () => {
    await inside()
    entered()
    await gate
  })
  await Promise.race([ready, done])
  return { release, done }
}
