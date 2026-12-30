import { rm } from "node:fs/promises"
import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { ArticleImageStore } from "#server/infrastructure/communication/repositories/article-image-store.ts"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import { parseAttachableSgid } from "#server/infrastructure/shared/global-id.ts"
import {
  createArticle,
  createArticleImage,
  DAY,
  HOUR,
  isStored,
  photo,
  pick,
  rows,
  shift,
  storedPath,
  testDatabase,
  testStorage,
} from "./support.ts"

testDatabase()
testStorage()

const store = new ArticleImageStore()
const webp = photo("photo_lossy.webp")
const storeWebp = () => store.store({ data: webp, contentType: "image/webp", width: 64, height: 48 })
const fileOf = async (recordId: number) => {
  const file = await fileStore.find({ recordType: "Orm::ArticleImage", recordId, name: "file" })
  if (!file) throw new Error("aucun fichier")
  return file
}
const NOW = new Date()

test(
  "store garde les octets avec leur format et leurs dimensions, déjà analysés, rattachés à aucun article",
  inRollback(async () => {
    const stored = await storeWebp()
    const [image] = await rows("article_images")
    if (!image) throw new Error("aucune image")

    expect(stored).toEqual({ publicId: image.public_id, sgid: stored.sgid, width: 64, height: 48 })
    expect(parseAttachableSgid(stored.sgid)).toEqual({ model: "Orm::ArticleImage", id: image.id })
    expect(image.public_id).toHaveLength(14)
    expect(image).toMatchObject({ article_id: null, alt: null, content_type: "image/webp", byte_size: webp.length, width: 64, height: 48 })
    const file = await fileOf(image.id)
    expect(file).toMatchObject({ filename: "image.webp", contentType: "image/webp" })
    expect(JSON.parse((await rows("active_storage_blobs"))[0]?.metadata ?? "")).toMatchObject({ analyzed: true })
    expect(await fileStore.download(file)).toEqual(webp)
    expect(isStored(file.key)).toBe(true)
    await expect(store.store({ data: webp, contentType: "image/gif", width: 1, height: 1 })).rejects.toThrow("image/gif")
  }),
)

test(
  "find rend le format et l'état de l'article sans lire le fichier ; null pour une image inconnue",
  inRollback(async () => {
    const orphan = await storeWebp()
    const draft = await createArticleImage({ article_id: (await createArticle({ status: "draft" })).id, fixture: "photo.png" })
    const archived = await createArticleImage({ article_id: (await createArticle({ status: "archived", archived_at: NOW })).id })
    for (const { key } of await rows("active_storage_blobs")) await rm(storedPath(key))

    expect(await store.find({ publicId: orphan.publicId })).toEqual({ contentType: "image/webp", articleStatus: null })
    expect(await store.find({ publicId: draft.public_id })).toEqual({ contentType: "image/png", articleStatus: "draft" })
    expect(await store.find({ publicId: archived.public_id })).toEqual({ contentType: "image/jpeg", articleStatus: "archived" })
    expect(await store.find({ publicId: "inconnu0000000" })).toBeNull()
  }),
)

test(
  "download rend les octets ; null pour une image inconnue, sans fichier attaché, ou dont le fichier manque",
  inRollback(async () => {
    const orphan = await storeWebp()
    const draft = await createArticleImage({ article_id: (await createArticle({ status: "draft" })).id, fixture: "photo.png" })

    expect(await store.download({ publicId: orphan.publicId })).toEqual(webp)
    expect(await store.download({ publicId: draft.public_id })).toEqual(photo("photo.png"))
    expect(await store.download({ publicId: "inconnu0000000" })).toBeNull()

    await rm(storedPath((await fileOf(draft.id)).key))
    expect(await store.download({ publicId: draft.public_id })).toBeNull()
    await db().deleteFrom("active_storage_attachments").execute()
    expect(await store.download({ publicId: orphan.publicId })).toBeNull()
  }),
)

test(
  "purgeOrphans supprime les images jamais rattachées envoyées avant la limite, et leur fichier",
  inRollback(async () => {
    const before = shift(NOW, -48 * HOUR)
    const old = await createArticleImage({ created_at: shift(NOW, -49 * HOUR) })
    const recent = await createArticleImage({ created_at: shift(NOW, -47 * HOUR) })
    const attached = await createArticleImage({ article_id: (await createArticle()).id, created_at: shift(NOW, -30 * DAY) })
    const file = await fileOf(old.id)

    expect(await store.purgeOrphans({ before })).toBe(1)

    expect(pick(await rows("article_images"), "id").sort()).toEqual([recent.id, attached.id].sort())
    expect(pick(await rows("active_storage_blobs"), "id")).not.toContain(file.blobId)
    expect(isStored(file.key)).toBe(false)
    expect(await store.purgeOrphans({ before })).toBe(0)
  }),
)

test(
  "purgeOrphans ne touche jamais une couverture, même détachée",
  inRollback(async () => {
    const cover = await createArticleImage({ created_at: shift(NOW, -3 * DAY) })
    await createArticle({ cover_image_id: cover.id, cover_alt: "Couverture" })
    await db().updateTable("article_images").set({ article_id: null }).execute()

    expect(await store.purgeOrphans({ before: shift(NOW, -48 * HOUR) })).toBe(0)
    expect(await rows("article_images")).toHaveLength(1)
  }),
)
