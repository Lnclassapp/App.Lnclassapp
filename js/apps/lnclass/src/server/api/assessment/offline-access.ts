import type { Exercise } from "@lnclass/domain/assessment/entities/exercise"
import { StartSessionPolicy } from "@lnclass/domain/assessment/policies/start-session-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { refuseOutOfLevel } from "#server/api/catalog/reads-own-level.ts"
import type { AppContext } from "#server/http/env.ts"
import { notFound } from "#server/http/responses.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"

/** La même autorisation que le démarrage d'une copie, sans rien écrire. isBlocked : l'abonnement manque, l'appelant dit comment. */
export async function offlineAccess(
  c: AppContext & { var: { actor: Actor } },
  publicId: string,
): Promise<{ exercise: Exercise; isBlocked: boolean } | { refusal: Response }> {
  const { actor } = c.var
  const exercise = await new ExerciseRepository().findByPublicId({ publicId })
  if (!exercise) return { refusal: notFound(c) }
  const refusal = await refuseOutOfLevel(c, { exercisePublicId: exercise.publicId })
  if (refusal) return { refusal }
  // La garde écarte déjà qui n'est pas élève : le seul refus restant est l'exercice non publié, qui n'existe pas pour l'élève.
  if (!new StartSessionPolicy().call({ actor, exercise }).ok) return { refusal: notFound(c) }
  const { isBlocked } = await new StudentAccessQuery().call({ studentId: actor.userId, at: new Date() })
  return { exercise, isBlocked }
}
