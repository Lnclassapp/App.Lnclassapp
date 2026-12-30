import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Un élève ou un enseignant masque (ou réaffiche) une annonce qu'il lit, sauf une annonce officielle, écrite par une direction. */
export class DismissPolicy {
  /** readable : la règle de lecture pour cet acteur ; authorRole : le rôle du compte auteur. */
  call({ actor, readable, authorRole }: { actor: Actor | null; readable: boolean; authorRole: Actor["role"] | null }): Result {
    if (!(actor?.isStudent || actor?.isTeacher) || !readable) return failure("forbidden")
    return authorRole === "school_admin" ? failure("forbidden") : success()
  }
}
