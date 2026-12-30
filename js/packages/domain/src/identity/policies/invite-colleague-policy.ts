import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

export class InviteColleaguePolicy {
  /** school : l'établissement courant de l'acteur (actor.schoolId), null sans école. */
  call({ actor, school }: { actor: Actor | null; school: { readonly id: number | null; readonly isActive: boolean } | null }): Result {
    return actor?.isTeacher && school?.isActive && school.id === actor.schoolId ? success() : failure("forbidden")
  }
}
