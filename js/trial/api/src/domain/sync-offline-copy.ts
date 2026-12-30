// Mêmes règles, dans le même ordre, que app/domain/use_cases/assessment/sync_offline_copy.rb.
// Absents de l'essai : la pause des 3 copies, l'abonnement, les médailles, les lacunes et les devoirs.
import type { RejectReason } from "@lnclass/trial-contract"
import { clampTime } from "./copy-window.ts"
import type { Clock, CopyRepository, ExerciseReader, GradeCopy, PackSigner } from "./ports.ts"

/** Une copie lisible. La note du téléphone n'a pas de champ ici : elle ne peut donc pas être lue. */
export type CopyInput = {
  client_copy_id: string
  exercise_public_id: string
  pack_token: string
  started_at: Date
  submitted_at: Date
  answers: Record<string, unknown>
}

export type SyncOutcome = { status: "synced" | "already_synced"; percent: number } | { status: "rejected"; reason: RejectReason }

export type SyncDeps = { signer: PackSigner; exercises: ExerciseReader; copies: CopyRepository; grade: GradeCopy; clock: Clock }

const MAX_ANSWERS = 100

export async function syncOfflineCopy(deps: SyncDeps, studentId: string, input: CopyInput): Promise<SyncOutcome> {
  const check = deps.signer.check(input.pack_token, deps.clock())
  if (check.state === "expired") return rejected("expired")
  if (check.state === "invalid" || check.pack.student_public_id !== studentId) return rejected("wrong_owner")

  const known = await deps.copies.findPercent(studentId, input.client_copy_id)
  if (known !== null) return { status: "already_synced", percent: known }

  const exercise = await deps.exercises.find(input.exercise_public_id)
  if (exercise === null) return rejected("forbidden")
  if (exercise.public_id !== check.pack.exercise_public_id) return rejected("wrong_owner")
  if (!exercise.published) return rejected("forbidden")
  if (exercise.digest !== check.pack.digest) return rejected("stale")
  if (!answersBelongTo(exercise.questions, input.answers)) return rejected("invalid")

  const { percent, answers, results } = deps.grade(exercise.questions, input.answers)
  const receivedAt = deps.clock()
  const submittedAt = clampTime(input.submitted_at, check.pack.issued_at, receivedAt)
  const startedAt = clampTime(input.started_at, check.pack.issued_at, receivedAt)
  const stored = await deps.copies.insert({
    student_public_id: studentId,
    client_copy_id: input.client_copy_id,
    exercise_public_id: exercise.public_id,
    percent,
    answers,
    results,
    started_at: new Date(Math.min(startedAt.getTime(), submittedAt.getTime())),
    submitted_at: submittedAt,
    received_at: receivedAt,
  })
  if (stored) return { status: "synced", percent }

  const winner = await deps.copies.findPercent(studentId, input.client_copy_id)
  if (winner === null) throw new Error("copie en double, mais introuvable")
  return { status: "already_synced", percent: winner }
}

const rejected = (reason: RejectReason): SyncOutcome => ({ status: "rejected", reason })

// Une réponse mal formée compte non répondue (le correcteur) ; une question étrangère refuse la copie entière (menace R5).
function answersBelongTo(questions: readonly { id: number }[], answers: Record<string, unknown>): boolean {
  const ids = new Set(questions.map((question) => String(question.id)))
  const keys = Object.keys(answers)
  return keys.length <= MAX_ANSWERS && keys.every((key) => ids.has(key))
}
