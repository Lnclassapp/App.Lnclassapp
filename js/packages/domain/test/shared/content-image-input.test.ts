import { expect, test } from "vitest"
import { ArticleImageInput } from "../../src/communication/dtos/article-image-input.ts"
import { ContentImage } from "../../src/shared/content-image.ts"
import { ContentImageInput } from "../../src/shared/content-image-input.ts"
import { fileOf, fixture, latin1, png, unread } from "../communication/builders.ts"

const error = (dto: ContentImageInput) => (dto.isValid ? null : dto.errors.toRecord().file)
const input = (bytes: Uint8Array) => new ContentImageInput({ file: fileOf(bytes) })

test("une petite image est admise, sans ses métadonnées", () => {
  const dto = input(fixture("photos/photo_exif.jpg"))
  expect(dto).toMatchObject({ isValid: true, contentType: "image/jpeg" })
  expect(Buffer.from(dto.data).includes("PhoneMaker")).toBe(false)
})

test("au-delà de 300 Ko, l'image est refusée avant toute lecture, et la raison compte en Ko", () => {
  expect(error(new ContentImageInput({ file: unread(ContentImage.MAX_BYTES + 1) }))).toEqual([{ code: "too_heavy", count: 300 }])
  expect(ContentImageInput.modelKey).toBe("dtos/shared/content_image_input")
})

test("1200 px de côté sont admis, 1201 refusés", () => {
  expect(error(input(png(1200, 10)))).toBeNull()
  expect(error(input(png(1201, 10)))).toEqual([{ code: "too_large", count: 1200 }])
})

test("un SVG renommé en .png est refusé pour son format", () => {
  expect(error(input(latin1('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')))).toEqual(["content_type"])
  expect(error(input(latin1(' \n<?xml version="1.0"?><svg/>')))).toEqual(["content_type"])
})

test("l'image d'article garde ses propres plafonds", () => {
  expect(new ArticleImageInput({ file: fileOf(png(1600, 10)) }).isValid).toBe(true)
})
