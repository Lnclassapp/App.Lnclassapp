import { db } from "@lnclass/db"
import type { StudyRoomData } from "@lnclass/domain/classroom/entities/study-room-grading"
import type { StudyRoomAnswers, StudyRoomChoice, StudyRoomInput, StudyRoomQuestion } from "#contracts/classroom/study-room-copies.ts"

const text = (value: unknown): string | null => (typeof value === "string" ? value : null)
const count = (value: unknown): number => (typeof value === "number" ? value : 0)
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
const choices = (value: unknown): StudyRoomChoice[] =>
  (list(value) as StudyRoomData[]).map(({ id, text }) => ({ id: String(id), text: String(text ?? "") }))

/** Une question figée en base (clés de Rails) en question d'écran, champ par champ : une correction ne passe jamais. */
export const studyRoomQuestion = (row: StudyRoomData): StudyRoomQuestion => ({
  key: String(row.key),
  input: String(row.input) as StudyRoomInput,
  type: text(row.type),
  exercise: text(row.exercise),
  statement: text(row.statement),
  prompt: text(row.prompt) ?? "",
  details: text(row.details),
  points: typeof row.points === "number" ? row.points : null,
  options: choices(row.options),
  choices: choices(row.choices),
  blankOptions: list(row.blank_options).map(choices),
  blanks: count(row.blanks),
  unit: text(row.unit),
  pick: count(row.pick),
  starter: text(row.starter),
})

/** Les réponses d'une copie : textes, listes et associations, déjà jugés à l'enregistrement. */
export const studyRoomAnswers = (answers: unknown): StudyRoomAnswers => (answers ?? {}) as StudyRoomAnswers

type Sheet = { sessionId: number; studentId: number }

/** Inscrit à la séance et non retiré. */
export async function isTakingPart({ sessionId, studentId }: Sheet): Promise<boolean> {
  const row = await db()
    .selectFrom("study_room_participations")
    .select("removed_at")
    .where("study_room_session_id", "=", sessionId)
    .where("student_id", "=", studentId)
    .executeTakeFirst()
  return row?.removed_at === null
}

/** Le sujet figé d'une séance ; null tant que personne ne l'a ouvert. */
export async function frozenQuestions(sessionId: number): Promise<StudyRoomQuestion[] | null> {
  const row = await db()
    .selectFrom("study_room_subjects")
    .select("questions")
    .where("study_room_session_id", "=", sessionId)
    .executeTakeFirst()
  return row ? (row.questions as StudyRoomData[]).map(studyRoomQuestion) : null
}

export async function receivedCopy({ sessionId, studentId }: Sheet): Promise<{ answers: StudyRoomAnswers; revision: number } | null> {
  const row = await db()
    .selectFrom("study_room_copies")
    .select(["answers", "revision"])
    .where("study_room_session_id", "=", sessionId)
    .where("student_id", "=", studentId)
    .executeTakeFirst()
  return row ? { answers: studyRoomAnswers(row.answers), revision: row.revision } : null
}
