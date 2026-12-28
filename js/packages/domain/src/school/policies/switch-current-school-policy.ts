import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Changer d'établissement courant : l'enseignant, vers un des siens (ADR-0094 §4.3). */
export class SwitchCurrentSchoolPolicy {
  /** attached : une ligne teacher_schools existe pour cet enseignant et cet établissement. */
  call({ actor, attached }: { actor: Actor | null; attached: boolean }): Result {
    return actor?.isTeacher && attached ? success() : failure("forbidden")
  }
}
