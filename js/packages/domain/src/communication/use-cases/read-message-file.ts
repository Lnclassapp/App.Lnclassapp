import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { ReadFilePolicy } from "../policies/read-file-policy.ts"
import type { AttachmentKind, AttachmentStorePort, ByteRange, StoredFile } from "../ports/attachment-store-port.ts"
import type { MessageRepositoryPort } from "../ports/message-repository-port.ts"
import type { ReadableMessagesPort } from "../ports/readable-messages-port.ts"
import { present } from "./present.ts"

const isKind = (kind: string): kind is AttachmentKind => kind === "image" || kind === "audio"

type Dependencies = {
  messages: MessageRepositoryPort
  readable: ReadableMessagesPort
  attachments: AttachmentStorePort
  policy: ReadFilePolicy
  clock: Clock
}

/** Lit l'image ou l'audio d'une annonce après la règle de lecture, par plage d'octets ; tout refus est not_found. */
export class ReadMessageFile {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  async call(input: { actor: Actor | null; publicId: string; kind: string; range?: ByteRange | null }): Promise<Result<StoredFile>> {
    const { actor, publicId, kind, range = null } = input
    const { messages, readable, attachments, policy, clock } = this.#deps
    const message = await messages.findByPublicId({ publicId })
    if (message === null || !isKind(kind)) return failure("not_found")

    const isReadable = await readable.isReadable({ reader: await readable.readerFor({ actor }), publicId, now: clock.now() })
    const allowed = policy.call({ actor, message, readable: isReadable, authorRole: await messages.authorRole({ message }) })
    if (!allowed.ok) return allowed

    const file = await attachments.read({ messageId: present(message.id), kind, range })
    return file === null ? failure("not_found") : success(file)
  }
}
