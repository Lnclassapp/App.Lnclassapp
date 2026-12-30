import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Message } from "../entities/message.ts"

const LIVE: readonly string[] = ["scheduled", "published"]

/** L'équipe retire toute annonce d'un autre auteur, la direction celles des enseignants de son établissement. */
export class WithdrawPolicy {
  /**
   * message : null si le publicId est inconnu ; authorRole : le rôle du compte auteur. Hors droit, l'annonce n'existe pas pour
   * l'acteur ; le droit d'abord, puis l'état.
   */
  call({ actor, message, authorRole }: { actor: Actor | null; message: Message | null; authorRole: Actor["role"] | null }): Result {
    if (!actor || !message?.isModeratableBy(actor, { authorRole })) return failure("not_found")
    // Un brouillon n'est pas retiré (il resterait gelé) ; archivée et retirée sont figées.
    return LIVE.includes(message.status) ? success() : failure("conflict")
  }
}
