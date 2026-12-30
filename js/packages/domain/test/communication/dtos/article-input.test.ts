import { expect, test } from "vitest"
import { ArticleInput } from "../../../src/communication/dtos/article-input.ts"

type Fields = NonNullable<ConstructorParameters<typeof ArticleInput>[0]>
const input = (fields: Fields = {}) =>
  new ArticleInput({ title: "Réviser le BEPC", excerpt: "Un plan.", body: "<div>Texte</div>", signature: "team", ...fields })
const errors = (dto: ArticleInput) => (dto.isValid ? {} : dto.errors.toRecord())
const x = (count: number) => "x".repeat(count)
const tooLong = (count: number) => [{ code: "too_long", count }]

test("un nouvel article est signé « L'équipe Lnclass », sans couverture ni image", () => {
  expect(new ArticleInput()).toMatchObject({
    title: "",
    excerpt: null,
    body: "",
    signature: "team",
    coverPublicId: null,
    coverUrl: null,
    coverAlt: null,
    imageAlts: new Map(),
    images: [],
  })
})

test("les saisies sont nettoyées des blancs superflus", () => {
  const dto = new ArticleInput({
    title: "  Réviser   le BEPC ",
    excerpt: " Un  plan. ",
    coverPublicId: " cover000000001 ",
    coverAlt: "  ",
    signature: " author ",
    imageAlts: { image000000001: " Un  tableau ", image000000002: " " },
  })
  expect(dto).toMatchObject({
    title: "Réviser le BEPC",
    excerpt: "Un plan.",
    coverPublicId: "cover000000001",
    coverAlt: null,
    signature: "author",
  })
  expect([...dto.imageAlts]).toEqual([
    ["image000000001", "Un tableau"],
    ["image000000002", null],
  ])
})

test("plafonds : titre 120, résumé 200, texte 100 000, textes de remplacement 150 ; signature team ou author", () => {
  expect(errors(input())).toEqual({})
  const full = { title: x(120), excerpt: x(200), body: x(100_000), coverAlt: x(150), imageAlts: { image000000001: x(150) } }
  expect(errors(input(full))).toEqual({})

  const over = input({
    title: x(121),
    excerpt: x(201),
    body: x(100_001),
    signature: "moi",
    coverAlt: x(151),
    imageAlts: { image000000001: x(151), image000000002: "court" },
  })
  expect(errors(over)).toEqual({
    title: tooLong(120),
    excerpt: tooLong(200),
    body: tooLong(100_000),
    signature: ["inclusion"],
    cover_alt: tooLong(150),
    "image_alts.image000000001": tooLong(150),
  })
  expect(Object.keys(errors(over))).toEqual(["title", "excerpt", "body", "signature", "cover_alt", "image_alts.image000000001"])
})

test("un titre est exigé dès le brouillon", () => {
  expect(errors(input({ title: " " }))).toEqual({ title: ["blank"] })
})

test("une longueur compte des caractères, pas des unités UTF-16", () => {
  expect(errors(input({ title: "😀".repeat(120) }))).toEqual({})
})

const image = (publicId: string, alt: string | null = null) => ({ publicId, sgid: `s-${publicId}`, url: `/blog/images/${publicId}`, alt })

test("les images du texte, dans l'ordre du texte, se gardent avec leur sgid, leur adresse et leur texte", () => {
  const images = [image("image000000002", "Un tableau"), image("image000000001")]
  expect(input({ images }).images).toEqual(images)
})

test("l'article à vérifier pour la publication reprend la saisie, la couverture et les images dans l'ordre du texte", () => {
  const dto = input({
    coverPublicId: "cover000000001",
    coverAlt: "Des élèves",
    images: [image("image000000002"), image("image000000001")],
    imageAlts: { image000000002: "Un cahier" },
  })
  const article = dto.toArticle({ status: "published" })
  expect(article).toMatchObject({
    title: "Réviser le BEPC",
    excerpt: "Un plan.",
    body: "<div>Texte</div>",
    signature: "team",
    status: "published",
    coverAlt: "Des élèves",
    cover: { publicId: "cover000000001", id: null, alt: null },
  })
  expect(article.images.map(({ publicId, alt }) => [publicId, alt])).toEqual([
    ["image000000002", "Un cahier"],
    ["image000000001", null],
  ])
  expect(Object.keys(article.publicationErrors)).toEqual(["image_alts.image000000001"])
  expect(input().toArticle({ status: "draft" }).cover).toBeNull()
})
