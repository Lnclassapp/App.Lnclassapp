import { expect, test } from "vitest"
import { ArticleImage } from "../../../src/communication/entities/article-image.ts"

test("JPEG, PNG ou WebP, 1 Mo, 1600 px de côté, 10 images dans le texte, 150 caractères de texte de remplacement", () => {
  expect(ArticleImage.CONTENT_TYPES).toEqual(["image/jpeg", "image/png", "image/webp"])
  expect([ArticleImage.MAX_MEGABYTES, ArticleImage.MAX_BYTES]).toEqual([1, 1_048_576])
  expect([ArticleImage.MAX_SIDE, ArticleImage.MAX_PER_ARTICLE, ArticleImage.ALT_MAX]).toEqual([1600, 10, 150])
})

test("une image porte ses valeurs ; son texte de remplacement est saisi s'il n'est pas blanc", () => {
  const fields = { publicId: "image000000001", alt: "Un tableau noir", width: 1600, height: 900 }
  const image = new ArticleImage(fields)

  expect(image).toEqual(new ArticleImage(fields))
  expect(image).toMatchObject({ ...fields, id: null, articleId: null, contentType: null, byteSize: null })
  expect(image.hasAlt).toBe(true)
  expect(new ArticleImage({ ...fields, alt: "  " }).hasAlt).toBe(false)
  expect(new ArticleImage({ publicId: "image000000001" }).hasAlt).toBe(false)
})
