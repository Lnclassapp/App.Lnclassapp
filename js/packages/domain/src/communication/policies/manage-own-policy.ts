import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Message } from "../entities/message.ts"

/**
 * Seul son auteur modifie, programme ou archive une annonce ; pour tout autre, équipe et direction comprises, elle n'existe pas
 * (retirer n'est pas modifier). Archivée ou retirée, elle est figée.
 */
export class ManageOwnPolicy {
  /** message : null si le publicId est inconnu. */
  call({ actor, message }: { actor: Actor | null; message: Message | null }): Result {
    if (!actor || !message || message.authorId !== actor.userId) return failure("not_found")
    // L'annonce d'un enseignant n'existe que dans l'établissement où il l'a écrite.
    if (actor.isTeacher && message.schoolId !== actor.schoolId) return failure("not_found")
    return message.isFrozen ? failure("conflict") : success()
  }
}
