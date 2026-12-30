import { db } from "@lnclass/db"
import type { AttachmentKind, AttachmentStorePort, ByteRange, StoredFile } from "@lnclass/domain/communication/ports/attachment-store-port"
import { fileStore, type Slot } from "#server/infrastructure/shared/file-store.ts"

const KINDS: readonly string[] = ["image", "audio"] satisfies AttachmentKind[]

/** Image et audio d'une annonce, sur le service de fichiers ; lecture par plage d'octets. */
export class AttachmentStore implements AttachmentStorePort {
  /** Le domaine a déjà lu le format dans les octets : pas d'identification, et le fichier naît analysé. */
  async attach({
    messageId,
    kind,
    io,
    contentType,
    filename,
  }: {
    messageId: number
    kind: AttachmentKind
    io: Uint8Array
    contentType: string
    filename: string
  }): Promise<true> {
    await fileStore.attach({ ...(await slot(messageId, kind)), data: io, filename, contentType, metadata: { analyzed: true } })
    return true
  }

  /** Tout de suite, pas plus tard : le fichier disparaît du bucket avant la réponse. */
  async remove({ messageId, kind }: { messageId: number; kind: AttachmentKind }): Promise<boolean> {
    return fileStore.purge(await slot(messageId, kind))
  }

  async isAttached({ messageId, kind }: { messageId: number; kind: AttachmentKind }): Promise<boolean> {
    return (await fileStore.find(await slot(messageId, kind))) !== null
  }

  /** Une plage ne télécharge que ses octets : un audio de 10 Mo se lit et se reprend par morceaux. */
  async read({
    messageId,
    kind,
    range,
  }: {
    messageId: number
    kind: AttachmentKind
    range?: ByteRange | null
  }): Promise<StoredFile | null> {
    const file = await fileStore.find(await slot(messageId, kind))
    if (!file) return null
    const served = range ? servedRange(range, file.byteSize) : null
    return {
      contentType: file.contentType ?? "",
      data: await fileStore.download(file, served ? { first: served.start, last: served.end } : undefined),
      byteSize: file.byteSize,
      range: served,
    }
  }
}

/** Liste blanche des kinds ; une annonce inconnue lève. */
async function slot(messageId: number, kind: AttachmentKind): Promise<Slot> {
  if (!KINDS.includes(kind)) throw new Error(`pièce jointe d'annonce inconnue : ${kind}`)
  await db().selectFrom("messages").select("id").where("id", "=", messageId).executeTakeFirstOrThrow()
  return { recordType: "Orm::Message", recordId: messageId, name: kind }
}

/** La plage servie, incluse et bornée au fichier ; null si elle est vide ou commence après sa fin. */
function servedRange({ start, end }: ByteRange, size: number): { start: number; end: number } | null {
  const first = start < 0 ? Math.max(size + start, 0) : start
  const last = end === null ? size - 1 : Math.min(end, size - 1)
  return first <= last ? { start: first, end: last } : null
}
