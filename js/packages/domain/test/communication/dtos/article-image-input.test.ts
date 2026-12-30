import { afterEach, expect, test, vi } from "vitest"
import { ArticleImageInput } from "../../../src/communication/dtos/article-image-input.ts"
import { ArticleImage } from "../../../src/communication/entities/article-image.ts"
import { ImageHeader } from "../../../src/shared/image-header.ts"
import { fileOf, fixture, latin1, png, unread, zeros } from "../builders.ts"

const input = (bytes: Uint8Array) => new ArticleImageInput({ file: fileOf(bytes) })
const error = (dto: ArticleImageInput) => (dto.isValid ? null : dto.errors.toRecord().file)

afterEach(() => vi.restoreAllMocks())

test.each([
  ["photo.jpg", "image/jpeg"],
  ["photo.png", "image/png"],
  ["photo_lossy.webp", "image/webp"],
])("%s est admise ; son format, sa taille et ses octets sont exposés", (name, contentType) => {
  const bytes = fixture(`photos/${name}`)
  const dto = input(bytes)
  expect(dto).toMatchObject({ isValid: true, contentType, width: 64, height: 48, byteSize: bytes.length })
  expect(bytes.equals(dto.data)).toBe(true)
})

test("BL-12 — l'Exif d'une photo est retiré des octets gardés", () => {
  const dto = input(fixture("photos/photo_exif.jpg"))
  expect(dto.isValid).toBe(true)
  expect(Buffer.from(dto.data).includes("PhoneMaker")).toBe(false)
  expect(ImageHeader.read(dto.data)?.metadata).toBe(false)
})

test.each([
  ["un GIF", fixture("article_images/animation.gif"), "content_type"],
  ["un WebP animé", fixture("article_images/animated.webp"), "content_type"],
  ["une photo HEIC", Buffer.concat([latin1("\0\0\0\x18ftypheic"), zeros(64)]), "content_type"],
  ["un texte renommé .jpg", fixture("article_images/fake.jpg"), "unreadable"],
  ["un fichier vide", zeros(0), "unreadable"],
  ["une image tronquée", fixture("photos/hostile/truncated.webp"), "unreadable"],
])("BL-12 — %s est refusé : %s", (_, bytes, code) => {
  expect(error(input(bytes))).toEqual([code])
})

test("BL-12 — 1 Mo + 1 octet est refusé avant toute lecture ; plus de 1600 px de côté aussi", () => {
  expect(error(new ArticleImageInput({ file: unread(ArticleImage.MAX_BYTES + 1) }))).toEqual([{ code: "too_heavy", count: 1 }])
  expect(error(input(png(1601, 1)))).toEqual([{ code: "too_large", count: 1600 }])
  expect(error(input(png(1, 1601)))).toEqual([{ code: "too_large", count: 1600 }])
  expect(error(input(png(1600, 2)))).toBeNull()
})

test("les octets gardés sont relus : si le retrait laissait des métadonnées, l'image serait refusée", () => {
  const strip = vi.spyOn(ImageHeader, "strip").mockImplementation((bytes) => bytes)
  expect(error(input(fixture("photos/photo_exif.jpg")))).toEqual(["unreadable"])
  strip.mockImplementation(() => latin1("abîmé"))
  expect(error(input(fixture("photos/photo.jpg")))).toEqual(["unreadable"])
})

test("sans fichier : blank", () => {
  expect(error(new ArticleImageInput())).toEqual(["blank"])
  expect(ArticleImageInput.modelKey).toBe("dtos/communication/article_image_input")
})
