// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, expect, it, vi } from "vitest"
import type { EditArticleModel, RefusedPublicationModel, TeamArticleRow } from "#contracts/teams/articles.ts"
import { Refusal, type UploadedImage } from "#web/lib/image-upload.ts"
import { imageMessages } from "#web/screens/communication/article-form-helper.ts"
import { EditArticle } from "#web/screens/teams/articles/edit.tsx"
import { TeamArticles } from "#web/screens/teams/articles/index.tsx"
import { NewArticle } from "#web/screens/teams/articles/new.tsx"
import { mount, one, press, render, stubApi, texts } from "../communication/support.tsx"

const PATH = "/teams/blog"
const TEAM = { role: "team", path: PATH } as const

// Le réseau et le dessin des images sont ceux de l'éditeur ; ici, seule leur réponse compte.
const upload = vi.hoisted(() => ({ reply: null as ((file: File, url: string) => Promise<UploadedImage>) | null }))
vi.mock("#web/lib/image-upload.ts", async (original) => ({
  ...(await original<typeof import("#web/lib/image-upload.ts")>()),
  prepareImage: async (file: File) => file,
  uploadImage: (file: File, { url }: { url: string }) => upload.reply?.(file, url),
}))
afterEach(() => {
  upload.reply = null
})

const row = (attributes: Partial<TeamArticleRow>): TeamArticleRow => ({
  publicId: "pub",
  slug: "reviser-le-bepc",
  title: "Réviser le BEPC",
  status: "published",
  signature: "author",
  authorName: "Aya Traoré",
  publishedAt: "2026-10-05T09:00:00.000Z",
  archivedAt: null,
  updatedAt: "2026-10-10T09:00:00.000Z",
  readsCount: 1234,
  ...attributes,
})
const draft = row({
  publicId: "dra",
  slug: "a-venir",
  title: "À venir",
  status: "draft",
  signature: "team",
  publishedAt: null,
  updatedAt: "2026-10-09T23:30:00.000Z",
  readsCount: 0,
})
const archived = row({
  publicId: "arc",
  slug: "ancien",
  title: "Ancien",
  status: "archived",
  archivedAt: "2026-10-08T09:00:00.000Z",
  readsCount: 3,
})
const list = (rows: TeamArticleRow[], pages = 1) => <TeamArticles model={{ rows, totalCount: rows.length, page: 1, pages }} />

const image = (id: string, alt: string | null) => ({ publicId: id, sgid: `sgid-${id}`, url: `/blog/images/${id}`, alt })
const edited = (attributes: Partial<EditArticleModel> = {}): EditArticleModel => ({
  article: { publicId: "pub", slug: "reviser-le-bepc", status: "published", authorName: "Aya Traoré" },
  form: {
    title: "Réviser le BEPC",
    excerpt: "Un plan semaine par semaine.",
    body: '<div>Texte <figure data-trix-attachment="{&quot;sgid&quot;:&quot;sgid-img1&quot;}"></figure></div>',
    signature: "author",
    cover_public_id: "couv1",
    cover_alt: "Des élèves",
  },
  coverUrl: "/blog/images/couv1",
  images: [image("img1", "Une salle de classe")],
  ...attributes,
})

it("sans article : l'état vide et « Nouvel article » en fenêtre", async () => {
  const root = await render(list([]), TEAM)
  expect(texts(root, "h1")).toEqual(["Blog"])
  expect(one(root, "#main nav a[href='/teams']").textContent).toBe("Accueil")
  expect(one(root, "a#teams_articles_new[href='/teams/blog/new']").textContent).toBe("Nouvel article")
  expect(one(root, "#teams_articles_total").textContent).toBe("0 article")
  expect(one(root, "#teams_articles_empty").textContent).toContain("Aucun article pour l'instant")
  one(root, "#teams_articles_empty a[href='/teams/blog/new']")
  expect(root.querySelector("table")).toBeNull()
})

it("BL-17 : chaque article, son état, sa date et ses lectures « sans dédoublonnage »", async () => {
  const root = await render(list([row({}), draft, archived], 2), TEAM)
  expect(one(root, "#teams_articles_total").textContent).toBe("3 articles")
  expect(one(root, "table caption.sr-only").textContent).toBe("Articles du blog, du plus récemment modifié au plus ancien")
  expect(one(root, "thead th span.block").textContent).toBe("sans dédoublonnage")
  expect(one(root, "thead th details").textContent).toContain("Ouvertures de l'article publié, hors équipe")
  const cells = (id: string) => texts(one(root, `tbody#teams_articles_list tr#article_${id}`), "td").slice(0, 4)
  expect(cells("pub")).toEqual(["Réviser le BEPCÉcrit par Aya Traoré · signé de son nom", "Publié", "Publié le 5 octobre 2026", "1 234"])
  expect(cells("dra")).toEqual([
    "À venirÉcrit par Aya Traoré · signé « L'équipe Lnclass »",
    "Brouillon",
    "Modifié le 9 octobre 2026",
    "—Jamais publié",
  ])
  expect(cells("arc")).toEqual(["AncienÉcrit par Aya Traoré · signé de son nom", "Archivé", "Archivé le 8 octobre 2026", "3"])
  one(root, "tr#article_pub button[aria-label='Actions pour « Réviser le BEPC »']")
  one(root, "a[href*='page=2']")
})

it.each([
  [row({}), "Voir l'article", "Archiver", "archive"],
  [draft, "Aperçu", "Publier", "publish"],
  [archived, "Aperçu", "Remettre en ligne", "publish"],
])("le menu : Modifier en fenêtre, puis lire, puis le seul geste possible (%#)", async (article, read, gesture, action) => {
  const calls = stubApi({ [`PATCH /api${PATH}/${article.publicId}/${action}`]: { body: { flash: { kind: "notice", message: "Fait." } } } })
  const root = await mount(list([article]), TEAM)
  const menu = one(root, `#article_transitions_${article.publicId}.contents[role=none]`)
  expect(texts(menu, "[role=menuitem]")).toEqual(["Modifier", read, gesture])
  one(menu, `a[href='${PATH}/${article.publicId}/edit']`)
  one(menu, `a[href='/blog/${article.slug}']`)
  await press(one(menu, "button[role=menuitem]"))
  expect(calls).toEqual([`PATCH /api${PATH}/${article.publicId}/${action}`])
})

it("une publication refusée ouvre la fiche sur ce qui manque ; un enregistrement refusé prend sa place ; fermée, elle disparaît", async () => {
  const refused: RefusedPublicationModel = {
    ...edited({ article: { publicId: "dra", slug: "a-venir", status: "draft", authorName: "Aya Traoré" }, images: [image("img1", null)] }),
    errors: { excerpt: ["Écrivez le résumé : il est obligatoire pour publier."], "image_alts.img1": ["Saisissez le texte de l'image 1."] },
    refresh: true,
  }
  stubApi({
    [`PATCH /api${PATH}/dra/publish`]: { status: 422, body: refused },
    [`PATCH /api${PATH}/dra`]: { status: 422, body: { errors: { title: ["Indiquez le titre de l'article."] } } },
  })
  const root = await mount(list([draft]), TEAM)
  await press(one(root, "#article_transitions_dra button"))
  const banner = one(root, "dialog#article-modal #article_publish_refused[role=alert]")
  expect(banner.textContent).toContain("Publication impossible")
  expect(texts(banner, "li")).toEqual(["Écrivez le résumé : il est obligatoire pour publier.", "Saisissez le texte de l'image 1."])
  expect(one(root, "#article_excerpt_error").textContent).toBe("Écrivez le résumé : il est obligatoire pour publier.")
  one(root, "#article_image_alts_img1[aria-invalid=true][aria-describedby='article_image_alts_img1_hint article_image_alts_img1_error']")

  await act(async () => one(root, "form#article-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))
  expect(root.querySelector("#article_publish_refused, #article_excerpt_error")).toBeNull()
  expect(one(root, "#article_title_error").textContent).toBe("Indiquez le titre de l'article.")

  await act(async () => one<HTMLDialogElement>(root, "dialog#article-modal").close())
  expect(root.querySelector("dialog#article-modal")).toBeNull()
})

it("un nouvel article : titre, résumé et compteur, couverture, texte illustré, signature", async () => {
  const root = await render(<NewArticle />, TEAM)
  const dialog = one(root, "dialog#article-modal")
  expect(dialog.textContent).toContain("L'article est créé en brouillon")
  expect(one(dialog, "button#article-submit[type=submit][form=article-form]").textContent).toBe("Créer le brouillon")
  const form = one(dialog, `form#article-form[action='${PATH}'][method=post]`)
  one(form, "input#article_title[name='article[title]'][maxlength='120'][required][data-autofocus]")
  expect(one(form, "#article_title_hint").textContent).toMatch(/^120 caractères au plus\. L'adresse/)
  one(form, "textarea#article_excerpt[maxlength='200']")
  expect(one(form, "p#article_excerpt_count[aria-hidden=true]").textContent).toBe("0 / 200")
  const cover = one(form, "fieldset#article_cover")
  expect(one(cover, "legend").textContent).toBe("Image de couverture (facultative)")
  one(cover, "img#article_cover_preview[hidden]")
  one(cover, "#article_cover_placeholder:not([hidden])")
  one(cover, "input#article_cover_file[type=file][accept='image/jpeg,image/png,image/webp']:not([name])")
  one(cover, "button#article_cover_remove[hidden]")
  expect(one(cover, "#article_cover_file_hint").textContent).toContain("1600 pixels de côté et 1 Mo au plus")
  one(cover, "p#article_cover_upload_error[role=alert][hidden]")
  one(cover, "input#article_cover_public_id[type=hidden][name='article[cover_public_id]']")
  one(cover, "input#article_cover_alt[name='article[cover_alt]'][maxlength='150']:not([required])")
  one(form, "#article_editor input[type=hidden][name='article[body]']")
  expect(one(form, "#article_body_hint").textContent).toBe(
    "Glissez, collez ou insérez jusqu'à 10 images, de 1 Mo chacune au plus après allègement.",
  )
  expect(one(form, "section#article_images[hidden]").querySelectorAll("li")).toHaveLength(0)
  one(form, "input[type=radio][name='article[signature]'][value=team][checked]")
  expect(texts(form, "fieldset#article_signature label")).toEqual(["L'équipe Lnclass", "Awa"])
  expect(root.querySelector("select, #article_publish_refused")).toBeNull()
})

it("un article enregistré : adresse fixe, couverture, images du texte et leur description", async () => {
  const root = await render(<EditArticle model={edited()} />, TEAM)
  expect(one(root, "dialog#article-modal").textContent).toContain(
    "Cet article est en ligne : vos modifications seront visibles dès l'enregistrement.",
  )
  expect(one(root, "button#article-submit").textContent).toBe("Enregistrer")
  one(root, `form#article-form[action='${PATH}/pub']`)
  one(root, "input#article_title[value='Réviser le BEPC']")
  expect(one(root, "#article_title_hint").textContent).toContain("L'adresse reste /blog/reviser-le-bepc")
  expect(one(root, "p#article_excerpt_count").textContent).toBe("28 / 200")
  one(root, "img#article_cover_preview[src='/blog/images/couv1']:not([hidden])")
  one(root, "#article_cover_placeholder[hidden]")
  one(root, "button#article_cover_remove:not([hidden])")
  one(root, "input#article_cover_public_id[value=couv1]")
  one(root, "input#article_cover_alt[value='Des élèves']")
  expect(one(root, "input[name='article[body]']").getAttribute("value")).toContain("sgid-img1")
  const line = one(root, "section#article_images:not([hidden]) li#article_image_img1[data-sgid=sgid-img1]")
  one(line, "img[src='/blog/images/img1'][alt=''][loading=lazy]")
  expect(one(line, "label[for=article_image_alts_img1] span[data-number]").textContent).toBe("1")
  one(line, "input#article_image_alts_img1[name='article[image_alts][img1]'][value='Une salle de classe']")
  expect(one(line, ".ui-badge").parentElement?.hidden).toBe(true)
  expect(one(root, "#article_images_title").textContent).toBe("Images du texte (1)")
  // Le blanc tient au texte : seul entre deux commentaires de React, Chrome le perd et lit « texte(1) », « image1 ».
  expect(one(root, "#article_images_title").firstChild?.textContent).toBe("Images du texte ")
  expect(one(root, "#article_images_list label").firstChild?.textContent).toBe("Texte de remplacement de l'image ")
  one(root, "input[type=radio][value=author][checked]")
  expect(root.querySelector("#article_publish_refused")).toBeNull()
})

it("les messages d'image : plafonds écrits d'avance, jetons du moment laissés", () => {
  expect(imageMessages.too_heavy).toBe("L'image dépasse 1 Mo, même allégée.")
  expect(imageMessages.too_many).toBe("L'article a déjà 10 images dans son texte.")
  expect(imageMessages.refused).toContain("%{name}")
  expect(imageMessages.uploaded).toContain("%{number}")
})

const photo = new File(["x"], "plage.png", { type: "image/png" })
const sent: UploadedImage = { public_id: "neuve", sgid: "sgid-neuve", url: "/blog/images/neuve", width: 64, height: 48 }
async function choose(root: HTMLElement): Promise<void> {
  const field = one<HTMLInputElement>(root, "#article_cover_file")
  Object.defineProperty(field, "files", { configurable: true, value: [photo] })
  await act(async () => field.dispatchEvent(new Event("change", { bubbles: true })))
}

it("la couverture part seule, dès son choix ; « Retirer » la vide et rend le focus au fichier", async () => {
  const urls: string[] = []
  upload.reply = async (_, url) => {
    urls.push(url)
    return sent
  }
  const root = await mount(<EditArticle model={edited()} />, TEAM)
  await choose(root)
  await vi.waitFor(() => expect(one<HTMLInputElement>(root, "#article_cover_public_id").value).toBe("neuve"))
  expect(urls).toEqual(["/teams/blog/images?article=pub"])
  expect(one(root, "#article_cover_preview").getAttribute("src")).toBe("/blog/images/neuve")
  await press(one(root, "#article_cover_remove"))
  expect(one<HTMLInputElement>(root, "#article_cover_public_id").value).toBe("")
  expect(one(root, "#article_cover_preview").hidden).toBe(true)
  expect(document.activeElement?.id).toBe("article_cover_file")
})

it("une couverture refusée laisse celle d'avant ; « Enregistrer » attend l'envoi, puis dit que rien n'est enregistré", async () => {
  const calls = stubApi({})
  const answer = Promise.withResolvers<UploadedImage>()
  upload.reply = () => answer.promise
  const root = await mount(<EditArticle model={edited()} />, TEAM)
  await choose(root)
  expect(one(root, "#article_cover").getAttribute("aria-busy")).toBe("true")
  expect(one(root, "#article_cover_status").textContent).toBe("Envoi de l'image en cours…")
  await act(async () => one(root, "form#article-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))
  expect(one(root, "#article_cover_status").textContent).toBe(imageMessages.waiting)
  await act(async () => answer.reject(new Refusal("too_heavy")))
  await vi.waitFor(() => expect(document.activeElement?.id).toBe("article_cover_upload_error"))
  expect(one(root, "#article_cover_upload_error").textContent).toBe(
    `« plage.png » n'a pas été ajoutée. L'image dépasse 1 Mo, même allégée. ${imageMessages.not_saved}`,
  )
  one(root, "#article_cover_file[aria-invalid=true][aria-describedby='article_cover_file_hint article_cover_upload_error']")
  expect(one<HTMLInputElement>(root, "#article_cover_public_id").value).toBe("couv1")
  expect(calls).toEqual([])
})
