import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { MessageInput } from "../dtos/message-input.ts"
import type { Message } from "../entities/message.ts"
import type { ManageOwnPolicy } from "../policies/manage-own-policy.ts"
import type { PublishPolicy } from "../policies/publish-policy.ts"
import { Frozen } from "./create-message/parution.ts"
import { type Saved, type Targets, Writing, type WritingDependencies } from "./create-message/writing.ts"
import { present } from "./present.ts"

/** policy : l'auteur seul, rien de figé ; publishPolicy : pour qui, comme à la création (les destinataires peuvent changer). */
type Dependencies = WritingDependencies & { policy: ManageOwnPolicy; publishPolicy: PublishPolicy }
type Entry = { actor: Actor; dto: MessageInput; targets: Targets; now: Date; illustrationId: number | null }

/** Son auteur modifie une annonce ; publiée, elle garde ses dates et revient chez ceux qui l'avaient masquée ; sa parution suit le plafond, une fois. */
export class UpdateMessage extends Writing<Dependencies> {
  /** Refus : not_found (inconnue, ou d'un autre auteur), conflict (figée), forbidden, invalid. */
  async call({ actor, publicId, dto }: { actor: Actor | null; publicId: string; dto: MessageInput }): Promise<Result<Saved>> {
    const { messages, policy, publishPolicy, clock, transaction } = this.deps
    const read = await messages.findByPublicId({ publicId })
    const owned = policy.call({ actor, message: read })
    if (!owned.ok) return owned

    const message = present(read)
    const targets = await this.targets(actor, dto)
    const allowed = publishPolicy.call({ actor, ...targets })
    if (!allowed.ok && allowed.code === "forbidden") return allowed

    const now = clock.now()
    const live = message.status === "published" ? message : null
    const { errors, illustrationId } = await this.formErrors(dto, allowed, { now, live, carriedId: message.illustrationId })
    if (errors) return failure("invalid", errors)

    const entry = { actor: present(actor), dto, targets, now, illustrationId }
    try {
      return await transaction.call(() => (live ? this.#modify(live, entry) : this.#save(message, entry)))
    } catch (error) {
      if (error instanceof Frozen) return failure("conflict")
      throw error
    }
  }

  /**
   * Brouillon ou programmée à la lecture : relue sous le verrou de l'auteur. Parue entre-temps (« Publier » envoyé deux fois, ou
   * le passage du job), la saisie s'applique comme la modification de l'annonce en ligne : rien d'archivé ni de journalisé une
   * seconde fois. Sinon, une parution suit le plafond et se journalise ; un brouillon ou une programmée n'archive rien.
   */
  async #save(read: Message, entry: Entry): Promise<Result<Saved>> {
    const { actor, dto, targets, now, illustrationId } = entry
    const live = await this.lockAuthor(read.authorId, now, read.capSchoolId)
    const message = present(await this.deps.messages.findByPublicId({ publicId: present(read.publicId) }))
    if (message.status === "published") return this.#modify(message, entry)

    const archived = dto.status === "published" ? await this.makeRoom(live) : []
    const saved = await this.#write(message.with(this.written(dto, targets, illustrationId, actor)))
    await this.storeFiles(present(message.id), dto)
    await this.announce(saved, actor, now)
    return success({ message: saved, archived })
  }

  /**
   * Publiée : ses dates gardées (la saisie est relue avec elles), editedAt et rejets effacés dans la même transaction, rien
   * d'archivé ni de journalisé. La case « Prévenir les élèves » est figée à la publication : la saisie ne la change pas.
   */
  async #modify(message: Message, { actor, dto, targets, now, illustrationId }: Entry): Promise<Result<Saved>> {
    dto.isValidAt({ now, liveSince: message.publishedAt, liveUntil: message.endsAt })
    const written = this.written(dto, targets, illustrationId, actor)
    const saved = await this.#write(message.with({ ...written, pushRequested: message.pushRequested, editedAt: now }))
    const messageId = present(message.id)
    await this.deps.messages.clearDismissals({ messageId })
    await this.storeFiles(messageId, dto)
    return success({ message: saved, archived: [] })
  }

  /** Archivée ou retirée depuis la lecture : rien n'est écrit, et les archivages du plafond sont annulés. */
  async #write(message: Message): Promise<Message> {
    const written = await this.deps.messages.update({ message })
    if (written === null) throw new Frozen()
    return written
  }
}
