import { createHash } from "node:crypto"
import { Event } from "../../../analytics/entities/event.ts"
import type { EventLogPort } from "../../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../../identity/entities/actor.ts"
import { Message } from "../../entities/message.ts"
import type { AttachmentStorePort } from "../../ports/attachment-store-port.ts"
import type { MessageRepositoryPort } from "../../ports/message-repository-port.ts"
import { present } from "../present.ts"

export type ParutionDependencies = { messages: MessageRepositoryPort; attachments: AttachmentStorePort; eventLog: EventLogPort }

/**
 * Levée dans la transaction de la parution quand l'annonce s'est figée depuis sa lecture (archivée ou retirée) : l'exception
 * annule tout ce que la transaction a écrit, archivages compris.
 */
export class Frozen extends Error {
  override readonly name = "Frozen"
}

/** Le plafond d'annonces en ligne, appliqué à chaque parution : création publiée, publication par l'auteur, passage du job. */
export abstract class Parution<Dependencies extends ParutionDependencies> {
  protected readonly deps: Dependencies

  constructor(deps: Dependencies) {
    this.deps = deps
  }

  /**
   * En tête de la transaction : verrouille le compte auteur jusqu'à sa fin, et rend ses annonces en ligne, la plus ancienne
   * d'abord. Une annonce existante qui paraît se relit APRÈS ce verrou, quand une parution concurrente est finie et se voit.
   * schoolId : Message.capSchoolId, l'établissement des annonces d'un enseignant, sinon null.
   */
  protected lockAuthor(authorId: number, now: Date, schoolId: number | null): Promise<Message[]> {
    return this.deps.messages.liveOf({ authorId, now, schoolId })
  }

  /**
   * Un fait announcement_published sur le compte de l'auteur, une fois par annonce ; une audience hors liste n'écrit rien. Le
   * résultat du journal n'est pas une erreur (l'adaptateur le signale) : la parution continue.
   */
  protected async recordPublication(message: Message, author: Actor, now: Date): Promise<void> {
    if (!Message.AUDIENCES.includes(message.audience)) return

    const hasAudio = await this.deps.attachments.isAttached({ messageId: present(message.id), kind: "audio" })
    const fact = `announcement_published:${message.id}:${author.userId}`
    await this.deps.eventLog.record({
      event: new Event({
        name: "announcement_published",
        userId: author.userId,
        role: author.role,
        schoolId: message.schoolId,
        occurredAt: now,
        dedupKey: `ann:${createHash("sha256").update(fact).digest("hex")}`,
        properties: { audience: message.audience, has_audio: hasAudio },
      }),
    })
  }

  /**
   * Les plus anciennes de live sont archivées jusqu'à ce qu'il en reste LIVE_CAP - 1 : l'annonce qui paraît, relue sous le
   * verrou, n'est pas encore en ligne. Une annonce figée entre-temps n'est pas réécrite. → les archivées, la plus ancienne d'abord.
   */
  protected async makeRoom(live: readonly Message[]): Promise<Message[]> {
    const excess = Math.max(live.length - (Message.LIVE_CAP - 1), 0)
    const archived: Message[] = []
    for (const message of live.slice(0, excess)) {
      const written = await this.deps.messages.update({ message: message.with({ status: "archived" }) })
      if (written !== null) archived.push(written)
    }
    return archived
  }
}
