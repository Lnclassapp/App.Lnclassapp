import { readFileSync } from "node:fs"
import { join } from "node:path"
import { crc32, deflateSync } from "node:zlib"
import type { UploadedFile } from "../../src/communication/dtos/illustration-input.ts"
import { Message, type NewMessage } from "../../src/communication/entities/message.ts"
import { Actor } from "../../src/identity/entities/actor.ts"
import type { Result } from "../../src/shared/result.ts"

const FILES = join(import.meta.dirname, "../../../../../test/fixtures/files")
/** Les fichiers d'essai de Rails : photos, enregistrements réels, images hostiles. */
export const fixture = (path: string): Buffer => readFileSync(join(FILES, path))
export const fileOf = (bytes: Uint8Array): UploadedFile => ({ size: bytes.length, read: () => bytes })
/** Un fichier dont le contenu ne doit jamais être lu : son poids seul le refuse. */
export const unread = (size: number): UploadedFile => ({
  size,
  read: () => {
    throw new Error("lu avant le contrôle du poids")
  },
})
export const latin1 = (text: string): Buffer => Buffer.from(text, "latin1")
export const zeros = (count: number): Buffer => Buffer.alloc(count)
export const uint32 = (value: number): Buffer => {
  const bytes = zeros(4)
  bytes.writeUInt32BE(value)
  return bytes
}

export function pngChunk(type: string, data: Uint8Array = zeros(0)): Buffer {
  const body = Buffer.concat([latin1(type), data])
  return Buffer.concat([uint32(data.length), body, uint32(crc32(body))])
}
/** Un PNG RVB bien formé, uni, sans bibliothèque : de quoi éprouver le plafond des côtés. */
export function png(width: number, height: number): Buffer {
  const row = Buffer.concat([zeros(1), Buffer.alloc(3 * width, 0x80)])
  const header = Buffer.concat([uint32(width), uint32(height), Buffer.of(8, 2, 0, 0, 0)])
  const rows = deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))
  return Buffer.concat([latin1("\x89PNG\r\n\x1a\n"), pngChunk("IHDR", header), pngChunk("IDAT", rows), pngChunk("IEND")])
}

type ActorFields = Partial<ConstructorParameters<typeof Actor>[0]>
export const actor = (role: Actor["role"], fields: ActorFields = {}): Actor => new Actor({ userId: 1, ...fields, role })
export const announcement = (fields: Partial<NewMessage> & { id?: number } = {}): Message =>
  new Message({
    id: 1,
    authorId: 7,
    title: "Devoirs communs",
    body: "Lundi.",
    audience: "students",
    illustration: "info",
    status: "published",
    schoolId: 10,
    ...fields,
  })
/** « ok », ou le code du refus. */
export const outcome = (result: Result): string => (result.ok ? "ok" : result.code)
