import { ReadFilePolicy } from "@lnclass/domain/communication/policies/read-file-policy"
import type { ByteRange, StoredFile } from "@lnclass/domain/communication/ports/attachment-store-port"
import { ReadMessageFile } from "@lnclass/domain/communication/use-cases/read-message-file"
import { systemClock } from "@lnclass/domain/shared/clock"
import { orErrorPage } from "#server/api/shared/error-page.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { log } from "#server/http/log.ts"
import { alsoAtRailsPath } from "#server/http/protection.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import { AttachmentStore } from "#server/infrastructure/communication/repositories/attachment-store.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { FileNotFoundError } from "#server/infrastructure/shared/file-store.ts"

const RANGE = /^bytes=(\d*)-(\d*)$/

export default (router: Router): void => {
  // ADR-0078 : l'image et l'audio d'une annonce ne se servent qu'à ceux qui la lisent ; l'audio se lit par morceaux.
  router.get("/api/announcements/:public_id/:kind{image|audio}", signedIn(), alsoAtRailsPath(), async (c, next) => {
    const { public_id: publicId, kind } = c.req.param()
    const range = requestedRange(c.req.header("range"))
    try {
      const result = await read().call({ actor: c.var.actor, publicId, kind, range })
      return orErrorPage(c, next, await sendResult(c, result, (file) => serve(file, kind)))
    } catch (error) {
      if (!(error instanceof FileNotFoundError)) throw error
      log.error("message_file_missing", { publicId, kind })
      return orErrorPage(c, next, notFound(c))
    }
  })
}

function serve({ data, contentType, byteSize, range }: StoredFile, kind: string): Response {
  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": `inline; filename="${kind}"; filename*=UTF-8''${kind}`,
    "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes",
  })
  if (range) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${byteSize}`)
  return new Response(new Uint8Array(data), { status: range ? 206 : 200, headers })
}

/** « bytes=0-499 », « bytes=500- », « bytes=-500 » (les derniers) ; toute autre forme : le fichier entier. */
function requestedRange(header: string | undefined): ByteRange | null {
  const [, first, last] = RANGE.exec(header ?? "") ?? []
  if (first === undefined || last === undefined || (first === "" && Number(last) === 0)) return null
  if (first === "") return { start: -Number(last), end: null }
  return { start: Number(first), end: last === "" ? null : Number(last) }
}

const read = (): ReadMessageFile =>
  new ReadMessageFile({
    messages: new MessageRepository(),
    readable: new ReadableMessages(),
    attachments: new AttachmentStore(),
    policy: new ReadFilePolicy(),
    clock: systemClock,
  })
