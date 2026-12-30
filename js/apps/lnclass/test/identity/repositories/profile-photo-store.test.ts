import { mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db } from "@lnclass/db"
import { afterAll, beforeAll, expect, it } from "vitest"
import { config, configure } from "#server/config.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { student, withDatabase } from "./support.ts"

const PHOTOS = join(import.meta.dirname, "../../../../../../test/fixtures/files/photos")
const photo = async (name: string) => new Uint8Array(await readFile(join(PHOTOS, name)))
const store = new ProfilePhotoStore()

let root: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "profile-photos-"))
  configure({ ...config(), storage: { service: "test", root, bucket: null } })
})
afterAll(async () => {
  configure(null)
  await rm(root, { recursive: true, force: true })
})

const blobs = (userId: number) =>
  db()
    .selectFrom("active_storage_attachments as attachment")
    .innerJoin("active_storage_blobs as blob", "blob.id", "attachment.blob_id")
    .selectAll("blob")
    .where("attachment.record_type", "=", "Orm::User")
    .where("attachment.name", "=", "photo")
    .where("attachment.record_id", "=", userId)
    .execute()
const blobOf = async (userId: number) => {
  const [blob, ...others] = await blobs(userId)
  if (!blob || others.length > 0) throw new Error("un seul fichier attendu")
  return blob
}
const exists = async (id: number) => (await db().selectFrom("active_storage_blobs").select("id").where("id", "=", id).execute()).length > 0
const isStored = async (key: string) => (await readdir(root, { recursive: true })).some((path) => path.endsWith(key))

withDatabase()

// Sans transaction de test : l'envoi et l'effacement partent après la validation.
it("attach garde les octets et leur type, le blob naît analysé ; read les rend", async () => {
  const { id: userId } = await student()
  const data = await photo("photo.jpg")
  expect(await store.isAttached({ userId })).toBe(false)
  expect(await store.read({ userId })).toBeNull()

  expect(await store.attach({ userId, data, contentType: "image/jpeg" })).toBe(true)

  expect(await store.isAttached({ userId })).toBe(true)
  expect(await store.read({ userId })).toEqual({ contentType: "image/jpeg", data })
  const blob = await blobOf(userId)
  expect(blob).toMatchObject({ filename: "photo.jpg", content_type: "image/jpeg", byte_size: data.byteLength })
  expect(JSON.parse(blob.metadata ?? "")).toMatchObject({ analyzed: true })
  expect(await isStored(blob.key)).toBe(true)
})

it("une nouvelle photo remplace l'ancienne, dont le fichier est effacé", async () => {
  const { id: userId } = await student()
  await store.attach({ userId, data: await photo("photo.jpg"), contentType: "image/jpeg" })
  const old = await blobOf(userId)
  await store.attach({ userId, data: await photo("photo_lossy.webp"), contentType: "image/webp" })
  expect(await blobOf(userId)).toMatchObject({ filename: "photo.webp", content_type: "image/webp" })
  expect([await exists(old.id), await isStored(old.key)]).toEqual([false, false])
})

it("remove efface le fichier tout de suite et dit s'il y avait une photo", async () => {
  const { id: userId } = await student()
  await store.attach({ userId, data: await photo("photo.png"), contentType: "image/png" })
  const old = await blobOf(userId)
  expect(await store.remove({ userId })).toBe(true)
  expect(await store.isAttached({ userId })).toBe(false)
  expect([await exists(old.id), await isStored(old.key)]).toEqual([false, false])
  expect(await store.remove({ userId })).toBe(false)
})

it("un type inconnu ou un compte absent lève", async () => {
  const { id: userId } = await student()
  const data = await photo("photo.png")
  await expect(store.attach({ userId, data, contentType: "image/gif" })).rejects.toThrow("type de photo inconnu")
  await expect(store.attach({ userId: 0, data, contentType: "image/png" })).rejects.toThrow()
  await expect(store.read({ userId: 0 })).rejects.toThrow()
})
