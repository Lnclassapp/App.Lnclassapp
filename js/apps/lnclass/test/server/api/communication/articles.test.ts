import { db } from "@lnclass/db"
import { afterEach, beforeAll, expect, vi } from "vitest"
import type { ArticleModel, ArticlesModel } from "#contracts/communication/articles.ts"
import routes from "#server/api/communication/articles.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { ArticleRepository } from "#server/infrastructure/communication/repositories/article-repository.ts"
import { bodyWith, createArticle, createArticleImage } from "../../../communication/repositories/support.ts"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { check, testStorage } from "./support.ts"

const PHONE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36"
testStorage()
withDatabase()
beforeAll(() => testApp(routes))
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
})

const read = (client: Client, { slug }: { slug: string }, headers: Record<string, string> = {}) =>
  client.get<ArticleModel>(`/api/blog/${slug}`, { headers: { "User-Agent": PHONE, ...headers } })
const reads = async ({ id }: { id: number }) => (await stored(id)).reads_count
const stored = (id: number) => db().selectFrom("articles").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const field = () => signInAs("team", { team_role: "field" })
const outsiders = async () => [await signInAs("student"), await signInAs("teacher"), await signInAs("school_admin"), await field()]

check("BL-04 : un brouillon est introuvable pour un visiteur, un élève, un enseignant, une direction, le Terrain", async () => {
  const draft = await createArticle({ status: "draft", title: "Brouillon confidentiel", body: "<div>Le texte secret.</div>" })
  for (const client of [visitor(), ...(await outsiders())])
    expect(await read(client, draft)).toMatchObject({ status: 404, json: { error: "not_found" } })
  expect(await reads(draft)).toBe(0)
  expect((await read(visitor(), { slug: "adresse-inconnue" })).status).toBe(404)
})

check("BL-05 : un article archivé répond 410 sans rien dire de lui, à un élève connecté aussi, et quitte la liste", async () => {
  const archived = await createArticle({ status: "archived", title: "Retiré du blog" })
  await createArticle({ title: "Toujours en ligne" })
  for (const client of [visitor(), await signInAs("student")])
    expect(await read(client, archived)).toMatchObject({ status: 410, text: '{"failed":true}' })
  const { json } = await visitor().get<ArticlesModel>("/api/blog")
  expect(json.rows.map(({ title }) => title)).toEqual(["Toujours en ligne"])
})

check("BL-11 : remis en ligne, un article répond à la même adresse, daté de sa première publication", async () => {
  const article = await createArticle({ published_at: new Date("2026-10-05T09:00:00Z") })
  const repository = new ArticleRepository()
  await repository.transition({ id: article.id, to: "archived", at: new Date("2026-10-20T00:00:00Z") })
  expect((await read(visitor(), article)).status).toBe(410)
  await repository.transition({ id: article.id, to: "published", at: new Date("2026-11-02T00:00:00Z") })
  expect(await read(visitor(), article)).toMatchObject({ status: 200, json: { publishedOn: "2026-10-05", status: "published" } })
})

check("l'équipe Contenu et Administration lit l'aperçu d'un brouillon et d'un archivé, sans rien compter", async () => {
  const articles = [
    await createArticle({ status: "draft", excerpt: null }),
    await createArticle({ status: "archived" }),
    await createArticle(),
  ]
  for (const team_role of ["content", "admin"] as const) {
    const client = await signInAs("team", { team_role })
    const statuses = []
    for (const article of articles) statuses.push((await read(client, article)).json.status)
    expect(statuses).toEqual(["draft", "archived", "published"])
  }
  expect(await Promise.all(articles.map(reads))).toEqual([0, 0, 0])
})

check(
  "BL-17 : visiteur et élève comptent, à chaque lecture ; ni l'équipe, ni un robot, ni un préchargement ; updated_at intact",
  async () => {
    const article = await createArticle()
    const student = await signInAs("student")
    for (const client of [visitor(), student, visitor(), student]) await read(client, article)
    expect(await reads(article)).toBe(4)

    await read(await field(), article)
    for (const robot of ["WhatsApp/2.23.20.0 A", "curl/8.5.0"]) await read(visitor(), article, { "User-Agent": robot })
    for (const name of ["Sec-Purpose", "X-Sec-Purpose", "Purpose"]) await read(visitor(), article, { [name]: "prefetch" })
    await read(visitor(), article, { "X-Purpose": "preview" })
    expect(await reads(article)).toBe(4)
    expect((await stored(article.id)).updated_at).toEqual(article.updated_at)
  },
)

check("BL-17 : la page lue par un navigateur compte une fois, demandée en HEAD jamais", async () => {
  const article = await createArticle()
  const app = await testApp(routes, {
    pages: async (_, { apiFetch }) => {
      const { status } = await apiFetch(`/api/blog/${article.slug}`)
      return new Response("", { status, headers: { "Content-Type": "text/html" } })
    },
  })
  const visit = (method: string) =>
    app.request(`http://localhost/blog/${article.slug}`, { method, headers: { "User-Agent": PHONE, Accept: "text/html" } })
  expect((await visit("HEAD")).status).toBe(200)
  expect(await reads(article)).toBe(0)
  expect((await visit("GET")).status).toBe(200)
  expect(await reads(article)).toBe(1)
  await testApp(routes)
})

check("une panne du compteur ne bloque jamais la page, et se dit ; un bogue remonte", async () => {
  const article = await createArticle()
  const told = vi.spyOn(console, "error").mockImplementation(() => {})
  captureLogs(() => {})
  const count = vi.spyOn(ArticleRepository.prototype, "incrementReads")
  count.mockRejectedValueOnce(Object.assign(new Error("base injoignable"), { code: "ECONNREFUSED" }))
  expect(await read(visitor(), article)).toMatchObject({ status: 200, json: { title: article.title } })
  expect(told.mock.calls).toEqual([[expect.stringMatching(new RegExp(`base injoignable .*handled: true.*"article_id":${article.id}`))]])

  count.mockRejectedValueOnce(new TypeError("bogue"))
  expect((await read(visitor(), article)).status).toBe(500)
})

check("BL-20 : tout compte connecté lit la liste, comme un visiteur", async () => {
  await createArticle({ title: "Pour tous" })
  for (const client of [visitor(), ...(await outsiders())]) {
    const { status, json } = await client.get<ArticlesModel>("/api/blog")
    expect([status, json.rows.map(({ title }) => title)]).toEqual([200, ["Pour tous"]])
  }
})

check("BL-01 : la liste, du plus récent au plus ancien, dix par page ; chaque page a son adresse canonique", async () => {
  const cover = await createArticleImage()
  for (let day = 1; day <= 11; day++) {
    const columns = day === 11 ? { cover_image_id: cover.id, cover_alt: "Des élèves", excerpt: "Un plan simple." } : {}
    await createArticle({ title: `Article ${day}`, published_at: new Date(Date.UTC(2026, 8, day, 9)), ...columns })
  }
  const first = (await visitor().get<ArticlesModel>("/api/blog")).json
  expect(first.rows.map(({ title }) => title)).toEqual(Array.from({ length: 10 }, (_, index) => `Article ${11 - index}`))
  expect(first).toMatchObject({ page: 1, pages: 2, canonical: "https://lnclass.com/blog" })
  expect(first.rows[0]).toEqual({
    slug: expect.any(String),
    title: "Article 11",
    excerpt: "Un plan simple.",
    publishedOn: "2026-09-11",
    cover: { publicId: cover.public_id, alt: "Des élèves", width: 64, height: 48 },
  })
  const second = (await visitor().get<ArticlesModel>("/api/blog?page=2")).json
  expect(second).toMatchObject({ page: 2, pages: 2, canonical: "https://lnclass.com/blog?page=2", rows: [{ title: "Article 1" }] })
  expect((await visitor().get("/api/blog?page=3")).status).toBe(404)
})

check("un numéro de page absent ou invalide lit la première page ; au-delà de la dernière, 404, même sans article", async () => {
  for (const query of ["", "?page=1", "?page=abc", "?page=0", "?page=-2", "?page[]=2", "?page=1000000", "?page=2&page=1"])
    expect(await visitor().get(`/api/blog${query}`), query).toMatchObject({ status: 200, json: { rows: [], page: 1, pages: 1 } })
  expect((await visitor().get("/api/blog?page=2")).status).toBe(404)
})

check("BL-18 : l'auteur est nommé s'il signe, « L'équipe Lnclass » (null) sinon, ou une fois son compte anonymisé", async () => {
  const { user } = await signInAs("team", { first_name: "Aya", last_name: "Bamba" })
  const signed = await createArticle({ author_id: user.id, signature: "author" })
  const plain = await createArticle({ author_id: user.id, signature: "team" })
  expect((await read(visitor(), signed)).json.authorName).toBe("Aya Bamba")
  expect((await read(visitor(), plain)).json.authorName).toBeNull()
  await db().updateTable("users").set({ anonymized_at: new Date() }).where("id", "=", user.id).execute()
  expect((await read(visitor(), signed)).json.authorName).toBeNull()
})

const article = async (body: string) => (await read(visitor(), await createArticle({ body }))).json.body ?? ""

check("BL-21 : une image du texte garde ses dimensions, son texte, sa légende ; rien d'interne ne sort", async () => {
  const image = await createArticleImage({ alt: "Une salle « claire »" })
  const cited = bodyWith([image]).replace("></action-text", ' caption="La <salle>"></action-text')
  const body = await article(cited)
  expect(body).toBe(
    `<div>Le texte de l'article.</div><action-text-attachment><figure><img loading="lazy" decoding="async" class="bg-mist" ` +
      `src="/blog/images/${image.public_id}" alt="Une salle « claire »" width="64" height="48">` +
      `<figcaption class="mt-2 text-center text-sm text-mute">La &lt;salle&gt;</figcaption></figure></action-text-attachment>`,
  )
})

check("deux images voulues côte à côte forment une galerie ; une image disparue laisse sa marque", async () => {
  const images = [await createArticleImage(), await createArticleImage()]
  const gone = await createArticleImage()
  const gallery = bodyWith(images, "").replace("<div></div>", "").replaceAll("content-type", 'presentation="gallery" content-type')
  const written = `<div>${gallery}</div>${bodyWith([gone], "Fin.")}`
  await db().deleteFrom("article_images").where("id", "=", gone.id).execute()
  const body = await article(written)
  expect(body).toMatch(/^<div class="attachment-gallery attachment-gallery--2"><action-text-attachment><figure><img /)
  expect(body.match(/<img /g)).toHaveLength(2)
  expect(body).toMatch(/<div>Fin\.<\/div><action-text-attachment>☒<\/action-text-attachment>$/)
})

check("un texte hostile est nettoyé à l'affichage ; un grand titre devient h2", async () => {
  const body = await article(
    `<h1>Semaine 1</h1><div onclick="x()">Bon<script>alert(1)</script><img src="x" onerror="y()"><a href="javascript:z()">lien</a></div>`,
  )
  expect(body).toBe("<h2>Semaine 1</h2><div>Bon<a>lien</a></div>")
})
