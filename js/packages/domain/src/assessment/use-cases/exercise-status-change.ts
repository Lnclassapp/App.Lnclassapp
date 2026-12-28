import type { ManageContentPolicy } from "../../catalog/policies/manage-content-policy.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"

/** Ce que reçoivent PublishExercise, ArchiveExercise et CorrectExerciseText. */
export type ExerciseWriteDependencies = {
  exercises: Pick<ExerciseRepositoryPort, "findByPublicId" | "lock" | "correctText" | "transition">
  auditLog: Pick<AuditLogPort, "record">
  transaction: TransactionPort
  policy: Pick<ManageContentPolicy, "call">
  clock: Clock
}

/** Pose le statut et le journalise dans une transaction, puis rend l'exercice relu. */
export function changeStatus(
  { exercises, auditLog, transaction, clock }: ExerciseWriteDependencies,
  { actor, exercise, to }: { actor: Actor; exercise: Exercise; to: "published" | "archived" },
): Promise<Result<Exercise | null>> {
  const { id, publicId } = exercise
  return transaction.call(async () => {
    const at = clock.now()
    await exercises.transition({ id, to, at })
    await auditLog.record({
      action: `content.${to}`,
      actorId: actor.userId,
      at,
      subjectType: "Exercise",
      subjectId: id,
      metadata: { public_id: publicId },
    })
    return success(await exercises.findByPublicId({ publicId }))
  })
}
