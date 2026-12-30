import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { LevelAudience } from "../entities/level-audience.ts"

/** Un élève ne lit que les cours de son niveau, de sa série ou communs ; les autres rôles, tous. */
export class ReadOwnLevelPolicy {
  /** audience : celle de l'élève, null hors élève. Hors niveau : not_found, comme un brouillon, sans rien confirmer. */
  call(input: {
    actor: Actor | null
    audience: LevelAudience | null
    courseLevel: { readonly levelId: number; readonly seriesId: number | null }
  }): Result {
    const { actor, audience, courseLevel } = input
    if (actor === null) return failure("forbidden")
    return !actor.isStudent || audience?.covers(courseLevel) ? success() : failure("not_found")
  }
}
