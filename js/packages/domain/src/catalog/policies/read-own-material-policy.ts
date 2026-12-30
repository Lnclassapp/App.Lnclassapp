import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Un enseignant ne lit par son adresse que les leçons de ses matières dans son établissement courant, comme le catalogue ; les autres rôles, tout. */
export class ReadOwnMaterialPolicy {
  /** Hors de ses matières : not_found, comme un brouillon, sans rien confirmer. */
  call(input: { actor: Actor | null; ownMaterialSlugs: readonly string[]; materialSlug: string | null }): Result {
    const { actor, ownMaterialSlugs, materialSlug } = input
    if (actor === null) return failure("forbidden")
    return !actor.isTeacher || (materialSlug !== null && ownMaterialSlugs.includes(materialSlug)) ? success() : failure("not_found")
  }
}
