import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Message } from "../entities/message.ts"

const LIVE: readonly string[] = ["scheduled", "published"]

/** Servir l'image ou l'audio d'une annonce à ses lecteurs, à son auteur, et à l'équipe ou la direction qui peut la retirer. */
export class ReadFilePolicy {
  /**
   * readable : la règle de lecture (ReadableMessagesPort) pour cet acteur ; authorRole : le rôle du compte auteur. Un refus est
   * not_found : pour qui n'a pas le droit, le fichier n'existe pas.
   */
  call({
    actor,
    message,
    readable,
    authorRole,
  }: {
    actor: Actor | null
    message: Message
    readable: boolean
    authorRole: Actor["role"] | null
  }): Result {
    if (actor === null) return failure("not_found")
    if (readable || message.authorId === actor.userId) return success()
    // Qui modère voit ce que sa liste montre : programmée ou publiée ; ni brouillon, ni archivée ou retirée.
    return message.isModeratableBy(actor, { authorRole }) && LIVE.includes(message.status) ? success() : failure("not_found")
  }
}
