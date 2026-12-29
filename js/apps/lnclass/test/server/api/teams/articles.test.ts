import { db } from "@lnclass/db"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, beforeAll, expect, vi } from "vitest"
import type { ArticleModel } from "#contracts/communication/articles.ts"
import type { EditArticleModel, RefusedPublicationModel, TeamArticlesModel } from "#contracts/teams/articles.ts"
import { trixHtml } from "#server/api/communication/article-body.ts"
import blog from "#server/api/communication/articles.routes.ts"
import routes from "#server/api/teams/articles.routes.ts"
import { ArticleRepository } from "#server/infrastructure/communication/repositories/article-repository.ts"
import {
  bodyWith,
  createArticle,
  createArticleImage,
  type ImageRow,
  rows,
  sgidOf,
  teamMember,
} from "../../../communication/repositories/support.ts"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { check, testStorage } from "../communication/support.ts"

testStorage()
withDatabase()
beforeAll(() => testApp([routes, blog]))
afterEach(() => vi.restoreAllMocks())

type Written = { redirect?: string; flash?: { kind: string; message: string }; errors?: Record<string, string[]>; refresh?: true }
const PATH = "/api/teams/blog"
const content = () => signInAs("team", { team_role: "content", first_name: "Aya", last_name: "Traoré" })
const admin = () => signInAs("team", { team_role: "admin", first_name: "Koffi", last_name: "Yao" })
const TITLE = "Réviser le BEPC en 4 semaines"
const input = (extra: object = {}) => ({
  title: TITLE,
  excerpt: "Un plan semaine par semaine.",
  body: "<div>Commencez par les <strong>maths</strong>.</div>",
  signature: "team",
  ...extra,
})
const create = (client: Client, extra?: object) => client.post<Written>(PATH, input(extra))
const update = (client: Client, id: string, extra?: object) => client.patch<Written>(`${PATH}/${id}`, input(extra))
const move = (client: Client, id: string, to: "publish" | "archive") => client.patch<Written>(`${PATH}/${id}/${to}`)
const reload = ({ id }: { id: number }) => db().selectFrom("articles").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const imageRow = ({ id }: ImageRow) => db().selectFrom("article_images").selectAll().where("id", "=", id).executeTakeFirst()
const audits = async () => (await rows("audit_events")).map((row) => [row.action, row.actor_id, row.subject_type, row.subject_id])
const notice = (message: string) => ({ flash: { kind: "notice", message } })
const MISSING_EXCERPT = "Écrivez le résumé : il est obligatoire pour publier."
const alt = (number: number) => `Saisissez le texte de remplacement de l'image ${number} : il est obligatoire pour publier.`
/** Un brouillon et les images de son texte, déjà rattachées comme par un enregistrement. */
const withImages = async (images: ImageRow[], columns: Parameters<typeof createArticle>[0] = {}) => {
  const article = await createArticle({ status: "draft", body: bodyWith(images), ...columns })
  if (images.length > 0)
    await db()
      .updateTable("article_images")
      .set({ article_id: article.id })
      .where(
        "id",
        "in",
        images.map(({ id }) => id),
      )
      .execute()
  return article
}

check("BL-08 : Terrain, enseignant, élève, direction : 403 partout, visiteur : 401 ; rien ne change", async () => {
  const [article, draft] = [await createArticle({ title: "En ligne" }), await createArticle({ status: "draft", title: "Brouillon" })]
  const outsiders = [await signInAs("team", { team_role: "field" }), await signInAs("teacher"), await signInAs("student")]
  for (const [client, status] of [
    ...[...outsiders, await signInAs("school_admin")].map((one) => [one, 403] as const),
    [visitor(), 401],
  ] as const) {
    const replies = [
      await client.get(PATH),
      await client.get(`${PATH}/new`),
      await client.get(`${PATH}/${draft.public_id}/edit`),
      await create(client),
      await update(client, draft.public_id, { title: "Autre" }),
      await client.put(`${PATH}/${draft.public_id}`, input()),
      await move(client, draft.public_id, "publish"),
      await move(client, article.public_id, "archive"),
    ]
    expect(replies.map((reply) => reply.status)).toEqual(replies.map(() => status))
  }
  expect((await rows("articles")).map(({ title, status }) => [title, status])).toEqual([
    ["En ligne", "published"],
    ["Brouillon", "draft"],
  ])
  expect((await audits()).filter(([action]) => String(action).startsWith("article."))).toEqual([])
})

check("la liste vide, puis tous les articles du plus récemment modifié, avec auteur réel, dates et lectures", async () => {
  const client = await admin()
  expect((await client.get(PATH)).json).toEqual({ rows: [], totalCount: 0, page: 1, pages: 1 })
  expect(await client.get(`${PATH}/new`)).toMatchObject({ status: 200, json: {} })

  const aya = await teamMember({ first_name: "Aya", last_name: "Traoré" })
  const days = { published: "2026-10-10", draft: "2026-10-09", archived: "2026-10-01" }
  const at = (day: string) => new Date(`${day}T09:00:00Z`)
  const published = await createArticle({
    author_id: aya.id,
    title: "Réviser le BEPC",
    signature: "author",
    reads_count: 1234,
    published_at: at("2026-10-05"),
    updated_at: at(days.published),
  })
  const archived = await createArticle({ status: "archived", archived_at: at("2026-10-08"), updated_at: at(days.archived) })
  const draft = await createArticle({ status: "draft", updated_at: at(days.draft) })
  const { rows: listed, totalCount } = (await client.get<TeamArticlesModel>(PATH)).json
  expect([totalCount, listed.map(({ publicId }) => publicId)]).toEqual([3, [published, draft, archived].map(({ public_id }) => public_id)])
  expect(listed[0]).toEqual({
    publicId: published.public_id,
    slug: published.slug,
    title: "Réviser le BEPC",
    status: "published",
    signature: "author",
    authorName: "Aya Traoré",
    publishedAt: "2026-10-05T09:00:00.000Z",
    archivedAt: null,
    updatedAt: "2026-10-10T09:00:00.000Z",
    readsCount: 1234,
  })
  expect(listed[2]?.archivedAt).toBe("2026-10-08T09:00:00.000Z")
})

check("20 articles par page, les suivants à la page 2 ; au-delà, la dernière", async () => {
  for (let number = 0; number < 21; number++) await createArticle({ status: "draft" })
  const client = await content()
  const sizes = []
  for (const query of ["", "?page=2", "?page=9"]) {
    const { json } = await client.get<TeamArticlesModel>(`${PATH}${query}`)
    sizes.push([json.page, json.rows.length, json.pages])
  }
  expect(sizes).toEqual([
    [1, 20, 2],
    [2, 1, 2],
    [2, 1, 2],
  ])
})

check("BL-07 : un membre Contenu crée un brouillon, l'image citée est rattachée avec son texte ; un autre le corrige", async () => {
  const [author, other] = [await admin(), await content()]
  const image = await createArticleImage()
  const body = await trixHtml(bodyWith([image]))
  const { status, json } = await create(author, { body, image_alts: { [image.public_id]: "Une salle de classe" } })
  expect([status, json]).toEqual([200, { redirect: "/teams/blog", ...notice(`Article « ${TITLE} » créé (brouillon).`) }])
  const [article] = await rows("articles")
  if (!article) throw new Error("article non créé")
  expect(article).toMatchObject({ slug: "reviser-le-bepc-en-4-semaines", status: "draft", author_id: author.user.id, signature: "team" })
  expect(await imageRow(image)).toMatchObject({ article_id: article.id, alt: "Une salle de classe" })

  expect((await update(other, article.public_id, { title: "Titre corrigé", body })).status).toBe(200)
  expect(await reload(article)).toMatchObject({ author_id: author.user.id, title: "Titre corrigé" })
  expect(await audits()).toEqual([
    ["article.created", author.user.id, "Article", article.id],
    ["article.updated", other.user.id, "Article", article.id],
  ])
})

check("une saisie refusée rend chaque erreur sous son champ, et rien n'est écrit", async () => {
  const client = await content()
  const image = await createArticleImage()
  const long = "é".repeat(151)
  const refused: [object, Record<string, string[]>][] = [
    [{ title: " " }, { title: ["Indiquez le titre de l'article."] }],
    [{ title: "a".repeat(121) }, { title: ["Le titre dépasse 120 caractères."] }],
    [{ signature: "" }, { signature: ["Choisissez une signature."] }],
    [{ cover_alt: long }, { cover_alt: ["Le texte de remplacement dépasse 150 caractères."] }],
    [
      { cover_public_id: "inconnue00000" },
      { cover_public_id: ["Cette image de couverture n'est plus disponible : choisissez-la de nouveau."] },
    ],
    [
      { image_alts: { [image.public_id]: long } },
      { [`image_alts.${image.public_id}`]: ["Le texte de remplacement dépasse 150 caractères."] },
    ],
  ]
  for (const [extra, errors] of refused) expect(await create(client, extra)).toMatchObject({ status: 422, json: { errors } })
  expect((await client.post(PATH, {})).status).toBe(400)
  expect(await rows("articles")).toEqual([])
})

check("un texte qui cite une image illisible est refusé ; ses images restent rattachées", async () => {
  const image = await createArticleImage()
  const article = await withImages([image])
  const body = `<action-text-attachment sgid="${sgidOf(image)}x" content-type="image/jpeg"></action-text-attachment>`
  const { status, json } = await update(await content(), article.public_id, { body })
  expect([status, json.errors]).toEqual([
    422,
    { body: ["Une image du texte n'est plus reconnue : retirez-la puis ajoutez-la de nouveau. Rien n'a été enregistré."] },
  ])
  expect((await imageRow(image))?.article_id).toBe(article.id)
})

check("un slug pris deux fois par des créations simultanées se dit en 422, jamais en 500", async () => {
  vi.spyOn(ArticleRepository.prototype, "create").mockResolvedValue(failure("conflict", { base: ["write_failed"] }))
  const { status, json } = await create(await content())
  expect([status, Object.keys(json.errors ?? {})]).toEqual([422, ["base"]])
  expect(json.errors?.base?.[0]).not.toContain("write_failed")
  expect(await audits()).toEqual([])
})

check("la modale de modification charge l'article enregistré : adresse, couverture, images du texte et leurs textes", async () => {
  const aya = await teamMember({ first_name: "Aya", last_name: "Traoré" })
  const [cover, image] = [await createArticleImage(), await createArticleImage({ alt: "Une salle de classe" })]
  const article = await withImages([image], {
    author_id: aya.id,
    status: "published",
    title: "Réviser le BEPC",
    signature: "author",
    cover_image_id: cover.id,
    cover_alt: "Des élèves",
  })
  const { json } = await (await admin()).get<EditArticleModel>(`${PATH}/${article.public_id}/edit`)
  const url = `/blog/images/${image.public_id}`
  expect(json).toEqual({
    article: { publicId: article.public_id, slug: article.slug, status: "published", authorName: "Aya Traoré" },
    form: {
      title: "Réviser le BEPC",
      excerpt: article.excerpt ?? "",
      body: expect.stringContaining("<figure data-trix-attachment="),
      signature: "author",
      cover_public_id: cover.public_id,
      cover_alt: "Des élèves",
    },
    coverUrl: `/blog/images/${cover.public_id}`,
    images: [{ publicId: image.public_id, sgid: sgidOf(image), url, alt: "Une salle de classe" }],
  })
})

check(
  "le texte passe au format de Trix, chaque image avec son adresse et ses dimensions ; déjà converti, il revient identique",
  async () => {
    const image = await createArticleImage()
    const trix = await trixHtml(bodyWith([image], "Avant l'image").replace("></action-text", ' caption="Le cahier"></action-text'))
    const [, attachment = "", attributes = ""] = /data-trix-attachment="([^"]*)" data-trix-attributes="([^"]*)"/.exec(trix) ?? []
    const json = (text: string): unknown => JSON.parse(text.replaceAll("&quot;", '"'))
    expect(json(attachment)).toEqual({
      sgid: sgidOf(image),
      contentType: "image/jpeg",
      filesize: image.byte_size,
      width: 64,
      height: 48,
      url: `/blog/images/${image.public_id}`,
    })
    expect(json(attributes)).toEqual({ caption: "Le cahier" })
    expect(trix).toContain("<div>Avant l'image</div>")
    expect(await trixHtml(trix)).toBe(trix)
    expect(await trixHtml("")).toBe("")
  },
)

check("un article inconnu : 404 à la modification, à l'enregistrement, à la publication, à l'archivage", async () => {
  const client = await content()
  const id = "inconnu0000000"
  const replies = [
    await client.get(`${PATH}/${id}/edit`),
    await update(client, id),
    await move(client, id, "publish"),
    await move(client, id, "archive"),
  ]
  expect(replies.map(({ status }) => status)).toEqual([404, 404, 404, 404])
})

check("BL-07 : une modification garde l'état ; un article en ligne le dit, et son résumé ne peut plus être vidé", async () => {
  const client = await content()
  const draft = await createArticle({ status: "draft", title: "Ancien titre" })
  const saved = await update(client, draft.public_id, { title: "Nouveau titre", excerpt: "" })
  expect(saved.json).toEqual({ redirect: "/teams/blog", ...notice("Article « Nouveau titre » enregistré.") })
  expect(await reload(draft)).toMatchObject({ title: "Nouveau titre", slug: draft.slug, status: "draft", excerpt: null })

  const online = await createArticle({ title: "En ligne" })
  const live = await update(client, online.public_id, { title: "En ligne" })
  expect(live.json.flash?.message).toMatch(/« En ligne » .*en ligne/)
  const emptied = await update(client, online.public_id, { title: "En ligne", excerpt: " " })
  expect([emptied.status, emptied.json.errors]).toEqual([422, { excerpt: [MISSING_EXCERPT] }])
  expect((await reload(online)).excerpt).toBe("Un plan semaine par semaine.")
})

check("BL-10 : un titre corrigé garde son adresse, qui répond toujours ; le même titre, une troisième fois, reçoit -3", async () => {
  const client = await content()
  for (let time = 0; time < 2; time++) await create(client, { title: "Réviser le BEPC" })
  await db().updateTable("articles").set({ status: "published", published_at: new Date() }).where("slug", "=", "reviser-le-bepc").execute()
  const article = (await rows("articles")).find(({ slug }) => slug === "reviser-le-bepc")
  await update(client, article?.public_id ?? "", { title: "Réviser le BEPC en 6 semaines" })
  await create(client, { title: "Réviser le BEPC" })
  expect((await rows("articles")).map(({ slug }) => slug).sort()).toEqual(["reviser-le-bepc", "reviser-le-bepc-2", "reviser-le-bepc-3"])
  const { status, json } = await visitor().get<ArticleModel>("/api/blog/reviser-le-bepc")
  expect([status, json.title]).toEqual([200, "Réviser le BEPC en 6 semaines"])
  expect((await visitor().get("/api/blog/reviser-le-bepc-en-6-semaines")).status).toBe(404)
})

check("retirer la couverture et une image du texte en un enregistrement supprime les deux", async () => {
  const [cover, image] = [await createArticleImage(), await createArticleImage({ alt: "Un schéma" })]
  const article = await withImages([image], { cover_image_id: cover.id, cover_alt: "Des élèves" })
  expect((await update(await content(), article.public_id, { cover_public_id: "" })).status).toBe(200)
  expect((await reload(article)).cover_image_id).toBeNull()
  expect(await rows("article_images")).toEqual([])
})

check(
  "BL-07 : Contenu et Administration publient, archivent, remettent en ligne à la date d'origine ; chaque geste au journal",
  async () => {
    for (const client of [await content(), await admin()]) {
      const article = await createArticle({ status: "draft", title: "Prêt" })
      const published = await move(client, article.public_id, "publish")
      expect([published.status, published.json]).toEqual([200, { flash: { kind: "notice", message: expect.stringContaining("« Prêt »") } }])
      const first = new Date("2026-09-28T09:00:00Z")
      await db().updateTable("articles").set({ published_at: first }).where("id", "=", article.id).execute()
      const archived = await move(client, article.public_id, "archive")
      expect((await reload(article)).status).toBe("archived")
      const back = await move(client, article.public_id, "publish")
      expect(await reload(article)).toMatchObject({ status: "published", published_at: first, archived_at: null })
      expect(new Set([published, archived, back].map(({ json }) => json.flash?.message)).size).toBe(3)
      const mine = (await audits()).filter(([, actor]) => actor === client.user.id).map(([action]) => action)
      expect(mine).toEqual(["article.published", "article.archived", "article.published"])
    }
  },
)

check("BL-09, BL-13 : publier un article incomplet est refusé, chaque manque nommé, l'article rendu tel qu'enregistré", async () => {
  const client = await admin()
  const [first, second, cover] = [await createArticleImage({ alt: "Une salle" }), await createArticleImage(), await createArticleImage()]
  const COVER = "Décrivez la couverture : son texte de remplacement est obligatoire pour publier."
  const cases: [Awaited<ReturnType<typeof createArticle>>, Record<string, string[]>][] = [
    [await createArticle({ status: "draft", excerpt: null }), { excerpt: [MISSING_EXCERPT] }],
    [await withImages([first, second]), { [`image_alts.${second.public_id}`]: [alt(2)] }],
    [await createArticle({ status: "draft", cover_image_id: cover.id, cover_alt: null }), { cover_alt: [COVER] }],
  ]
  for (const [article, errors] of cases) {
    const { status, json } = await client.patch<RefusedPublicationModel & Written>(`${PATH}/${article.public_id}/publish`)
    expect([status, json.errors, json.refresh, json.flash]).toEqual([422, errors, true, undefined])
    expect(json.article).toMatchObject({ publicId: article.public_id, status: "draft" })
    expect((await reload(article)).status).toBe("draft")
  }
  expect(await audits()).toEqual([])
})

check("un geste déjà fait, ou interdit, est un conflit : 422, et la liste se relit", async () => {
  const client = await content()
  const [online, draft] = [await createArticle({ title: "Déjà en ligne" }), await createArticle({ status: "draft", title: "Brouillon" })]
  for (const [article, to] of [
    [online, "publish"],
    [draft, "archive"],
  ] as const) {
    const { status, json } = await move(client, article.public_id, to)
    expect([status, json.refresh, json.flash?.kind, json.errors]).toEqual([422, true, "alert", undefined])
    expect(json.flash?.message).toContain(article.title)
  }
})
