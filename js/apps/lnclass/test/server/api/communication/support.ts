import { readFileSync } from "node:fs"
import { join } from "node:path"
import { inRollback } from "@lnclass/db/testing"
import type { AttachmentKind } from "@lnclass/domain/communication/ports/attachment-store-port"
import { it } from "vitest"
import type { AnnouncementCard } from "#contracts/communication/inboxes.ts"
import { AttachmentStore } from "#server/infrastructure/communication/repositories/attachment-store.ts"

export {
  actorOf,
  classroom,
  DAY,
  dismiss,
  HOUR,
  illustration,
  MINUTE,
  message,
  school,
  schoolAdmin,
  shift,
  student,
  teacher,
  teamMember,
} from "../../../communication/queries/support.ts"

export { testStorage } from "../../../communication/repositories/support.ts"

const FIXTURES = join(import.meta.dirname, "../../../../../../../test/fixtures/files")
export const fixture = (path: string): Uint8Array => new Uint8Array(readFileSync(join(FIXTURES, path)))
/** Un « MP3 » en ASCII : ses octets se comparent comme un texte. */
export const AUDIO = `ID3${"0123456789abcdef".repeat(16)}`

export const attach = (messageId: number, kind: AttachmentKind, data: Uint8Array | string, contentType: string) =>
  new AttachmentStore().attach({
    messageId,
    kind,
    io: typeof data === "string" ? new TextEncoder().encode(data) : data,
    contentType,
    filename: "fichier",
  })

/** Un test dont tout ce qui est écrit s'annule. */
export const check = (title: string, body: () => Promise<void>): void => void it(title, inRollback(body))
export const titles = (cards: readonly AnnouncementCard[]): string[] => cards.map(({ title }) => title)
