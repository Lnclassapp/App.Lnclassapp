import { db } from "@lnclass/db"
import { ArticleImage } from "@lnclass/domain/communication/entities/article-image"
import { beforeAll, expect } from "vitest"
import type { UploadedArticleImageModel } from "#contracts/teams/article-images.ts"
import routes from "#server/api/teams/article-images.routes.ts"
import { parseAttachableSgid } from "#server/infrastructure/shared/global-id.ts"
import { bodyWith, createArticle, createArticleImage, photo, rows } from "../../../communication/repositories/support.ts"
import { type Client, expectRights, signInAs, testApp, upload, visitor, withDatabase } from "../../../support/index.ts"
import { check, fixture, testStorage } from "../communication/support.ts"

testStorage()
withDatabase()
beforeAll(() => testApp(routes))

const PATH = "/api/teams/blog/images"
const content = () => signInAs("team", { team_role: "content" })
const image = (bytes: Uint8Array | string = photo("photo.jpg"), name = "photo.jpg", type = "image/jpeg") =>
  upload({}, { "article_image[file]": { bytes, name, type } })
const send = (client: Client, form: FormData | object = image(), query = "") =>
  client.post<UploadedArticleImageModel & { error?: string }>(`${PATH}${query}`, form)
const stored = async () => [(await rows("article_images")).length, (await rows("active_storage_blobs")).length]

check("201 : un JPEG d'un membre Contenu ; l'image n'est à aucun article", async () => {
  const { status, json } = await send(await content())
  expect([status, Object.keys(json)]).toEqual([201, ["public_id", "sgid", "url", "width", "height"]])
  const [row] = await rows("article_images")
  expect(json).toMatchObject({ public_id: row?.public_id, url: `/blog/images/${row?.public_id}`, width: 64, height: 48 })
  expect(parseAttachableSgid(json.sgid)).toEqual({ model: "Orm::ArticleImage", id: row?.id })
  expect(row).toMatchObject({ article_id: null, content_type: "image/jpeg", width: 64, height: 48 })
  expect(await stored()).toEqual([1, 1])
})

check("l'équipe Administration envoie aussi, un PNG comme un WebP", async () => {
  const client = await signInAs("team", { team_role: "admin" })
  expect((await send(client, image(photo("photo.png"), "photo.png", "image/png"))).status).toBe(201)
  expect((await send(client, image(photo("photo_lossy.webp"), "photo.webp", "image/webp"))).status).toBe(201)
})

check("BL-12 : chaque refus dit sa raison en 422, table et stockage vides", async () => {
  const client = await content()
  const heavy = new Uint8Array(ArticleImage.MAX_BYTES + 1)
  heavy.set([0xff, 0xd8, 0xff])
  const none = "Choisissez une image."
  const refused: [FormData | object, string][] = [
    [
      image(fixture("article_images/animation.gif"), "a.gif", "image/gif"),
      "Ce format n'est pas accepté : JPEG, PNG ou WebP fixe seulement.",
    ],
    [image(fixture("article_images/fake.jpg"), "fake.jpg"), "Ce fichier n'est pas une image lisible."],
    [image(heavy, "lourde.jpg"), "L'image dépasse 1 Mo, même allégée."],
    [upload({ autre: "rien" }), none],
    [upload({ "article_image[file]": "pas un fichier" }), none],
    [upload({ article_image: "texte" }), none],
    [{ article_image: ["a", "b"] }, none],
    [{}, none],
  ]
  for (const [form, error] of refused) expect(await send(client, form)).toMatchObject({ status: 422, json: { error } })
  expect(await stored()).toEqual([0, 0])
})

check("BL-08 : le Terrain, l'enseignant, la direction, l'élève : 403 ; un visiteur : 401 ; rien n'est stocké", async () => {
  await expectRights(`POST ${PATH}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403 }, { body: image() })
  expect(await send(await signInAs("team", { team_role: "field" }))).toMatchObject({ status: 403, json: { error: "forbidden" } })
  await send(visitor())
  expect(await stored()).toEqual([0, 0])
})

check("la dixième image du texte passe, la onzième est refusée ; un article inconnu : 404", async () => {
  const client = await content()
  const filled = async (count: number) => {
    const article = await createArticle({ status: "draft" })
    const images = []
    for (let number = 0; number < count; number++) images.push(await createArticleImage({ article_id: article.id }))
    await db()
      .updateTable("action_text_rich_texts")
      .set({ body: bodyWith(images) })
      .where("record_id", "=", article.id)
      .execute()
    return article
  }
  const [nine, full] = [await filled(9), await filled(10)]
  expect((await send(client, image(), `?article=${nine.public_id}`)).status).toBe(201)
  const before = await stored()
  const tooMany = { status: 422, json: { error: "L'article a déjà 10 images dans son texte." } }
  expect(await send(client, image(), `?article=${full.public_id}`)).toMatchObject(tooMany)
  expect(await send(client, image(), "?article=inconnu")).toMatchObject({ status: 404, json: { error: "not_found" } })
  expect(await stored()).toEqual(before)
  expect((await send(client, image(), "?article=")).status).toBe(201)
})
