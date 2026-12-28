import { rm } from "node:fs/promises"
import { create, inRollback } from "@lnclass/db/testing"
import type { AttachmentKind, ByteRange } from "@lnclass/domain/communication/ports/attachment-store-port"
import { expect, test } from "vitest"
import { AttachmentStore } from "#server/infrastructure/communication/repositories/attachment-store.ts"
import { FileNotFoundError, fileStore } from "#server/infrastructure/shared/file-store.ts"
import { isStored, photo, rows, storedPath, testDatabase, testStorage } from "./support.ts"

testDatabase()
testStorage()

const store = new AttachmentStore()
const AUDIO = new Uint8Array([0x49, 0x44, 0x33, ...Array.from({ length: 1024 }, (_, index) => index % 256)])
const LAST = AUDIO.length - 1
const START = new Date("2026-10-05T09:30:00Z")

const withMessage = (scenario: (messageId: number) => Promise<void>) =>
  inRollback(async () => {
    const author = await create("users")
    await scenario((await create("messages", { author_id: author.id, updated_at: START })).id)
  })
const attachAudio = (messageId: number, io = AUDIO) =>
  store.attach({ messageId, kind: "audio", io, contentType: "audio/mpeg", filename: "message.mp3" })
const attachImage = (messageId: number) =>
  store.attach({ messageId, kind: "image", io: photo("photo.png"), contentType: "image/png", filename: "affiche.png" })
const blob = async (messageId: number, name: AttachmentKind) => {
  const file = await fileStore.find({ recordType: "Orm::Message", recordId: messageId, name })
  if (!file) throw new Error("aucun fichier")
  return file
}

test(
  "attach range chaque kind avec son type et son nom, déjà analysé ; read le rend entier ; l'annonce est touchée",
  withMessage(async (messageId) => {
    expect(await store.isAttached({ messageId, kind: "image" })).toBe(false)
    expect(await store.read({ messageId, kind: "image" })).toBeNull()

    expect(await attachImage(messageId)).toBe(true)
    expect(await attachAudio(messageId)).toBe(true)

    const image = photo("photo.png")
    expect(await store.isAttached({ messageId, kind: "image" })).toBe(true)
    expect(await store.read({ messageId, kind: "image" })).toEqual({
      contentType: "image/png",
      data: image,
      byteSize: image.length,
      range: null,
    })
    expect(await blob(messageId, "image")).toMatchObject({ filename: "affiche.png", contentType: "image/png" })
    expect(await blob(messageId, "audio")).toMatchObject({ filename: "message.mp3", contentType: "audio/mpeg", byteSize: AUDIO.length })
    expect((await rows("active_storage_blobs")).map(({ metadata }) => JSON.parse(metadata ?? "").analyzed)).toEqual([true, true])
    expect((await rows("messages"))[0]?.updated_at.getTime()).toBeGreaterThan(START.getTime())
  }),
)

test(
  "un kind est image ou audio, tout autre est refusé ; une annonce inconnue lève",
  withMessage(async (messageId) => {
    await expect(store.read({ messageId, kind: "destroy" as AttachmentKind })).rejects.toThrow("destroy")
    await expect(store.isAttached({ messageId: 0, kind: "audio" })).rejects.toThrow()
    await expect(attachAudio(0)).rejects.toThrow()
    expect(await rows("messages")).toHaveLength(1)
  }),
)

const slice = (start: number, end: number) => ({ data: AUDIO.slice(start, end + 1), range: { start, end } })
const WHOLE = { data: AUDIO, range: null }
const RANGES: [string, ByteRange, { data: Uint8Array; range: ByteRange | null }][] = [
  ["le début", { start: 0, end: 3 }, slice(0, 3)],
  ["le milieu", { start: 100, end: 149 }, slice(100, 149)],
  ["ouverte : jusqu'à la fin", { start: 1000, end: null }, slice(1000, LAST)],
  ["négative : les derniers octets", { start: -10, end: null }, slice(LAST - 9, LAST)],
  ["négative plus longue que le fichier", { start: -5000, end: null }, slice(0, LAST)],
  ["une fin au-delà du fichier", { start: 1020, end: 5000 }, slice(1020, LAST)],
  ["le dernier octet", { start: LAST, end: LAST }, slice(LAST, LAST)],
  ["après la fin : tout le fichier", { start: AUDIO.length, end: null }, WHOLE],
  ["à l'envers : tout le fichier", { start: 10, end: 5 }, WHOLE],
]
test(
  "read rend une plage d'octets, bornée au fichier, et la taille du fichier entier",
  withMessage(async (messageId) => {
    await attachAudio(messageId)
    for (const [title, range, expected] of RANGES)
      expect(await store.read({ messageId, kind: "audio", range }), title).toEqual({
        contentType: "audio/mpeg",
        byteSize: AUDIO.length,
        ...expected,
      })
  }),
)

test(
  "un fichier absent du service lève, il n'est pas pris pour une annonce sans fichier",
  withMessage(async (messageId) => {
    await attachAudio(messageId)
    await rm(storedPath((await blob(messageId, "audio")).key))
    await expect(store.read({ messageId, kind: "audio" })).rejects.toThrow(FileNotFoundError)
  }),
)

test(
  "un nouveau fichier remplace l'ancien, dont le fichier est effacé",
  withMessage(async (messageId) => {
    await attachAudio(messageId)
    const old = await blob(messageId, "audio")
    const second = new TextEncoder().encode("ID3 seconde version")

    await attachAudio(messageId, second)

    expect((await store.read({ messageId, kind: "audio" }))?.data).toEqual(second)
    expect((await rows("active_storage_blobs")).map((row) => row.id)).not.toContain(old.blobId)
    expect(isStored(old.key)).toBe(false)
  }),
)

test(
  "remove efface le fichier tout de suite, dit s'il y en avait un, et laisse l'autre kind",
  withMessage(async (messageId) => {
    await attachAudio(messageId)
    await attachImage(messageId)
    const { key } = await blob(messageId, "audio")
    expect(isStored(key)).toBe(true)

    expect(await store.remove({ messageId, kind: "audio" })).toBe(true)

    expect(await store.isAttached({ messageId, kind: "audio" })).toBe(false)
    expect(isStored(key)).toBe(false)
    expect(await store.remove({ messageId, kind: "audio" })).toBe(false)
    expect(await store.isAttached({ messageId, kind: "image" })).toBe(true)
  }),
)
