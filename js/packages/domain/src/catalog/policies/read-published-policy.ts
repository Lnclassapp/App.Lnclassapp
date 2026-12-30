import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Hors équipe, on ne lit qu'un contenu publié dont toute la chaîne de parents est publiée. */
export class ReadPublishedPolicy {
  /** content : cours, fiche ou exercice. Sinon not_found : on ne confirme pas l'existence d'un brouillon. */
  call({ actor, content }: { actor: Actor | null; content: { readonly isReadableChainPublished: boolean } }): Result {
    if (actor === null) return failure("forbidden")
    return actor.isTeam || content.isReadableChainPublished ? success() : failure("not_found")
  }
}
