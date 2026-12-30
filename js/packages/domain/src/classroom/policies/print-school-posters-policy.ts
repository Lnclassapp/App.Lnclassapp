import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Imprimer le kit d'affiches d'un établissement : l'équipe, ou la direction de cet établissement. */
export class PrintSchoolPostersPolicy {
  /** Hors de son établissement, la direction ne le voit pas : not_found ; un élève : forbidden. */
  call({ actor, school }: { actor: Actor | null; school: { readonly id: number } }): Result {
    if (actor === null || actor.isStudent) return failure("forbidden")
    if (actor.isTeam || (actor.isSchoolAdmin && actor.schoolId === school.id)) return success()

    return failure("not_found")
  }
}
