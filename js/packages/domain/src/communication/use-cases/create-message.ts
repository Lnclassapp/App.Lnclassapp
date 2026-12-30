import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { MessageInput } from "../dtos/message-input.ts"
import { Message } from "../entities/message.ts"
import type { PublishPolicy } from "../policies/publish-policy.ts"
import { type Saved, type Targets, Writing, type WritingDependencies } from "./create-message/writing.ts"
import { present } from "./present.ts"

/** L'équipe, une direction ou un enseignant rédige une annonce : brouillon, programmée, ou publiée tout de suite sous le plafond de 3. */
export class CreateMessage extends Writing<WritingDependencies & { policy: PublishPolicy }> {
  /** Refus : forbidden, invalid (erreurs par champ). */
  async call({ actor, dto }: { actor: Actor | null; dto: MessageInput }): Promise<Result<Saved>> {
    const { policy, clock, transaction } = this.deps
    const targets = await this.targets(actor, dto)
    const allowed = policy.call({ actor, ...targets })
    if (!allowed.ok && allowed.code === "forbidden") return allowed

    const now = clock.now()
    const { errors, illustrationId } = await this.formErrors(dto, allowed, { now })
    if (errors) return failure("invalid", errors)

    return transaction.call(() => this.#create(present(actor), dto, targets, now, illustrationId))
  }

  /** Publiée tout de suite : une parution, sous le plafond ; brouillon et programmée n'archivent rien. */
  async #create(actor: Actor, dto: MessageInput, targets: Targets, now: Date, illustrationId: number | null): Promise<Result<Saved>> {
    const capSchoolId = Message.capSchoolId(targets)
    const archived = dto.status === "published" ? await this.makeRoom(await this.lockAuthor(actor.userId, now, capSchoolId)) : []
    const message = await this.deps.messages.create({
      message: new Message({ authorId: actor.userId, ...this.written(dto, targets, illustrationId, actor) }),
    })
    await this.storeFiles(present(message.id), dto)
    await this.announce(message, actor, now)
    return success({ message, archived })
  }
}
