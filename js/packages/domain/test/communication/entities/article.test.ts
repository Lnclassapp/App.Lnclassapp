import { expect, test } from "vitest"
import { Article, type ArticleFields } from "../../../src/communication/entities/article.ts"
import { ArticleImage } from "../../../src/communication/entities/article-image.ts"
import type { ContentStatus } from "../../../src/shared/content-status.ts"

const image = (publicId: string, alt: string | null = "Une salle de classe") => new ArticleImage({ publicId, alt })
const article = (fields: Partial<ArticleFields> = {}) =>
  new Article({
    title: "Réviser le BEPC en 4 semaines",
    excerpt: "Un plan semaine par semaine.",
    body: "<div>Commencez par les maths.</div>",
    signature: "team",
    status: "draft",
    ...fields,
  })
const cover = { cover: image("cover000000001"), coverAlt: "Des élèves au tableau" }

test("les plafonds et les signatures du blog", () => {
  expect([Article.TITLE_MAX, Article.EXCERPT_MAX, Article.BODY_MAX]).toEqual([120, 200, 100_000])
  expect(Article.SIGNATURES).toEqual(["team", "author"])
})

test("un brouillon s'enregistre avec son seul titre ; trop long, signature ou statut inconnus : refusé", () => {
  expect(new Article({ title: "Brouillon", signature: "team", status: "draft" }).isValid).toBe(true)

  const invalid = new Article({
    title: "x".repeat(121),
    excerpt: "x".repeat(201),
    body: "x".repeat(100_001),
    signature: "moi",
    status: "publié" as ContentStatus,
  })
  expect(invalid.isValid).toBe(false)
  expect(Object.entries(invalid.errors.toRecord())).toEqual([
    ["title", [{ code: "too_long", count: 120 }]],
    ["excerpt", [{ code: "too_long", count: 200 }]],
    ["body", [{ code: "too_long", count: 100_000 }]],
    ["signature", ["inclusion"]],
    ["status", ["inclusion"]],
  ])

  const untitled = new Article({ title: " ", signature: "team", status: "draft" })
  expect(untitled.isValid).toBe(false)
  expect(untitled.errors.toRecord()).toEqual({ title: ["blank"] })
})

test("un article au plafond exact est valide", () => {
  expect(article({ title: "é".repeat(120), excerpt: "😀".repeat(200), body: "x".repeat(100_000) }).isValid).toBe(true)
})

test("un article complet est publiable : aucune erreur", () => {
  const complete = article({ ...cover, images: [image("image000000001"), image("image000000002")] })

  expect(complete.publicationErrors).toEqual({})
  expect([complete.isDraft, complete.isPublished]).toEqual([true, false])
})

test("BL-09 : sans résumé ni texte, la publication nomme chaque champ", () => {
  const errors = article({ excerpt: "  ", body: "<div><br></div>&nbsp;" }).publicationErrors

  expect(Object.entries(errors)).toEqual([
    ["excerpt", ["blank"]],
    ["body", ["blank"]],
  ])
})

test("une espace insécable littérale (U+00A0), comme son entité, ne fait pas un texte", () => {
  expect(article({ body: "<div>\u00a0\u00a0</div>" }).publicationErrors).toEqual({ body: ["blank"] })
  expect(article({ body: null }).publicationErrors).toEqual({ body: ["blank"] })
})

test("un titre vide est nommé aussi, dans l'ordre du formulaire", () => {
  expect(Object.keys(article({ title: "", excerpt: null }).publicationErrors)).toEqual(["title", "excerpt"])
})

test("BL-13 : la couverture et chaque image sans texte de remplacement sont nommées, avec leur numéro", () => {
  const errors = article({ ...cover, coverAlt: " ", images: [image("image000000001"), image("image000000002", null)] }).publicationErrors

  expect(Object.entries(errors)).toEqual([
    ["cover_alt", ["blank"]],
    ["image_alts.image000000002", [{ code: "image_alt_blank", number: 2 }]],
  ])
})

test("sans couverture, aucun texte de remplacement de couverture n'est exigé", () => {
  expect(article({ cover: null, coverAlt: null }).publicationErrors).toEqual({})
})

test("au plus 10 images dans le texte, couverture non comptée", () => {
  const ten = Array.from({ length: 10 }, (_, index) => image(`image${String(index).padStart(9, "0")}`))

  expect(article({ ...cover, images: ten }).publicationErrors).toEqual({})
  expect(article({ images: [...ten, image("image999999999")] }).publicationErrors).toEqual({
    body: [{ code: "too_many_images", count: 10 }],
  })
})

test("l'état se lit sur le statut", () => {
  expect(article({ status: "published" }).isPublished).toBe(true)
  expect(article({ status: "archived" }).isArchived).toBe(true)
  expect(new Article({ status: "draft" }).images).toEqual([])
})
