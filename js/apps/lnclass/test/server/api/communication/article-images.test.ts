import { db } from "@lnclass/db"
import { afterEach, beforeAll, expect, vi } from "vitest"
import routes from "#server/api/communication/article-images.routes.ts"
import uploads from "#server/api/teams/article-images.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { ArticleImageStore } from "#server/infrastructure/communication/repositories/article-image-store.ts"
import { fileStore } from "#server/infrastructure/shared/file-store.ts"
import { createArticle, createArticleImage, type ImageRow, photo } from "../../../communication/repositories/support.ts"
import { expectNotFoundPage } from "../../../support/error-page.ts"
import { type Client, signInAs, testApp, upload, visitor, withDatabase } from "../../../support/index.ts"
import { check, testStorage } from "./support.ts"

const PUBLIC_CACHE = "max-age=31536000, public, immutable"
const PRIVATE_CACHE = "private, no-store"
testStorage()
withDatabase()
beforeAll(() => testApp([routes, uploads]))
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
})

const path = ({ public_id }: Pick<ImageRow, "public_id">) => `/blog/images/${public_id}`
const get = (client: Client, image: Pick<ImageRow, "public_id">, headers: Record<string, string> = {}) =>
  client.get(path(image), { headers })
const text = (name: string) => new TextDecoder().decode(photo(name))
const inArticle = async (status: string, fixture = "photo.jpg") => {
  const { id } = await createArticle({ status })
  return createArticleImage({ article_id: id, fixture })
}
const hidden = async () => [await inArticle("draft"), await inArticle("archived"), await createArticleImage()]

check("BL-14 : l'image d'un article publié se lit sans session, en cache public immuable et sans cookie ; connecté aussi", async () => {
  const [png, webp] = [await inArticle("published", "photo.png"), await inArticle("published", "photo_lossy.webp")]
  for (const client of [visitor(), await signInAs("student"), await signInAs("team", { team_role: "content" })])
    for (const [image, name, type] of [
      [png, "photo.png", "image/png"],
      [webp, "photo_lossy.webp", "image/webp"],
    ] as const) {
      const reply = await get(client, image)
      expect([reply.status, reply.text]).toEqual([200, text(name)])
      const headers = ["Content-Type", "Cache-Control", "Set-Cookie", "ETag"].map((header) => reply.headers.get(header))
      expect(headers).toEqual([type, PUBLIC_CACHE, null, `"${image.public_id}"`])
      expect(reply.headers.get("Content-Disposition")).toMatch(/^inline;/)
    }
  expect((await visitor().get(`/api${path(png)}`)).status).toBe(200)
})

check(
  "BL-14 : brouillon, archivé, non rattachée : 404 pour qui ne gère pas le blog, sans jamais lire le stockage, ETag ou non",
  async () => {
    const images = await hidden()
    const read = vi.spyOn(fileStore, "read")
    const field = await signInAs("team", { team_role: "field" })
    for (const client of [visitor(), await signInAs("student"), await signInAs("teacher"), await signInAs("school_admin"), field])
      for (const image of images)
        for (const headers of [{}, { "If-None-Match": "*" }]) {
          const reply = await get(client, image, headers)
          expect([reply.status, reply.json]).toEqual([404, { error: "not_found" }])
          expect(reply.headers.get("Cache-Control") ?? "").not.toContain("public")
        }
    expect(read).not.toHaveBeenCalled()
  },
)

check("qui gère le blog lit ces mêmes images, que rien ne garde", async () => {
  const images = await hidden()
  for (const team_role of ["content", "admin"] as const) {
    const client = await signInAs("team", { team_role })
    for (const image of images) {
      const reply = await get(client, image, { "If-None-Match": `"${image.public_id}"` })
      expect([reply.status, reply.text]).toEqual([200, text("photo.jpg")])
      expect([reply.headers.get("Cache-Control"), reply.headers.get("ETag")]).toEqual([PRIVATE_CACHE, null])
    }
  }
})

check("304 sans lire le stockage pour l'image déjà reçue ; une autre, ou un ETag périmé, est servie en entier", async () => {
  const [first, second] = [await inArticle("published"), await inArticle("published")]
  const read = vi.spyOn(fileStore, "read")
  const etag = (await get(visitor(), first)).headers.get("ETag") ?? ""
  read.mockClear()
  const known = await get(visitor(), first, { "If-None-Match": etag })
  expect([known.status, known.text, known.headers.get("ETag")]).toEqual([304, "", etag])
  expect([known.headers.get("Cache-Control"), known.headers.get("Set-Cookie")]).toEqual([PUBLIC_CACHE, null])
  expect(read).not.toHaveBeenCalled()
  expect((await get(visitor(), second, { "If-None-Match": etag })).status).toBe(200)
  expect(read).toHaveBeenCalledTimes(1)
})

check("une adresse inconnue répond 404 à tous", async () => {
  for (const client of [visitor(), await signInAs("team", { team_role: "content" })])
    expect((await get(client, { public_id: "inconnue" })).status).toBe(404)
})

check("ouverte dans un navigateur, une image inconnue ou d'un brouillon montre la page « Page introuvable »", async () => {
  const images = [{ public_id: "inconnue" }, ...(await hidden())]
  for (const image of images) await expectNotFoundPage(visitor(), path(image))
})

check("une ligne sans pièce jointe, ou dont le fichier manque au stockage : 404 jamais gardé, et le journal le dit", async () => {
  const lines: string[] = []
  captureLogs((line) => lines.push(line))
  const [unattached, vanished] = [await inArticle("published"), await inArticle("published")]
  await db().deleteFrom("active_storage_attachments").where("record_id", "=", unattached.id).execute()
  const blob = await db()
    .updateTable("active_storage_blobs")
    .set({ key: "cle-sans-fichier" })
    .where("id", "=", (query) => query.selectFrom("active_storage_attachments").select("blob_id").where("record_id", "=", vanished.id))
    .executeTakeFirst()
  expect(blob.numUpdatedRows).toBe(1n)
  for (const image of [unattached, vanished]) {
    const reply = await get(visitor(), image)
    expect([reply.status, reply.headers.get("Cache-Control"), reply.headers.get("ETag")]).toEqual([404, PRIVATE_CACHE, null])
    expect(lines.filter((line) => line.includes("article_image_missing") && line.includes(image.public_id))).toHaveLength(1)
  }
})

check("envoyée par un membre Contenu, l'image se lit aussitôt à son adresse, jamais par Active Storage", async () => {
  const client = await signInAs("team", { team_role: "content" })
  const file = { bytes: photo("photo.jpg"), name: "photo.jpg", type: "image/jpeg" }
  const sent = await client.post<{ url: string }>("/api/teams/blog/images", upload({}, { "article_image[file]": file }))
  expect(sent.text).not.toContain("active_storage")
  const reply = await client.get(sent.json.url)
  expect([reply.status, reply.text, reply.headers.get("Cache-Control")]).toEqual([200, text("photo.jpg"), PRIVATE_CACHE])
  expect(await new ArticleImageStore().find({ publicId: sent.json.url.split("/").at(-1) ?? "" })).toMatchObject({ articleStatus: null })
})
