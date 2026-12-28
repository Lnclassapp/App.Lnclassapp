import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, expect, test, vi } from "vitest"
import { ProfilePhotoInput } from "../../../src/identity/dtos/profile-photo-input.ts"
import { ProfilePhoto } from "../../../src/identity/entities/profile-photo.ts"
import { ImageHeader } from "../../../src/shared/image-header.ts"

const PHOTOS = join(import.meta.dirname, "../../../../../../test/fixtures/files/photos")
const fixture = (name: string) => readFileSync(join(PHOTOS, name))
const input = (bytes: Uint8Array) => new ProfilePhotoInput({ photo: { size: bytes.length, read: () => bytes } })
const error = (dto: ProfilePhotoInput) => {
  expect(dto.isValid).toBe(false)
  return dto.errors.toRecord().photo
}
const kept = (dto: ProfilePhotoInput) => Buffer.from(dto.data)

afterEach(() => vi.restoreAllMocks())

test.each([
  ["photo.jpg", "image/jpeg"],
  ["photo.png", "image/png"],
  ["photo_lossy.webp", "image/webp"],
])("%s est valide ; format, dimensions et octets se lisent", (name, contentType) => {
  const dto = input(fixture(name))
  expect(dto).toMatchObject({ isValid: true, contentType, width: 64, height: 48, byteSize: fixture(name).length })
  expect(kept(dto).equals(fixture(name))).toBe(true)
})

test("l'Exif d'une photo est retiré des octets gardés", () => {
  const dto = input(fixture("photo_exif.jpg"))
  expect(dto.isValid).toBe(true)
  expect(kept(dto).includes("PhoneMaker")).toBe(false)
  expect(ImageHeader.read(dto.data)?.metadata).toBe(false)
})

// Challenge de la PR #50 : des fichiers envoyés directement, sans le recadrage du navigateur.
test.each(["truncated.webp", "bomb_header.webp", "corrupt.webp", "bypass_exif.jpg"])("%s n'est pas une image acceptée", (name) => {
  expect(error(input(fixture(`hostile/${name}`)))).toEqual(["unsupported"])
})

// Challenge de la PR #65, M4 : Motion Photo ou image MPF après l'EOI, coupée au premier EOI du flux principal.
test("un JPEG avec une image secondaire et un secret après son EOI est gardé sans eux", () => {
  const dto = input(fixture("hostile/motion_photo_trailer.jpg"))
  expect(dto.isValid).toBe(true)
  expect(kept(dto).equals(fixture("photo.jpg"))).toBe(true)
  expect(kept(dto).includes("SECRET")).toBe(false)
})

test("un JPEG avec du remplissage avant son Exif est gardé sans Exif ni nom d'appareil caché", () => {
  const dto = input(fixture("hostile/bypass_fill.jpg"))
  expect(dto.isValid).toBe(true)
  expect(kept(dto).includes("Exif")).toBe(false)
  expect(kept(dto).includes("SECRETCAM")).toBe(false)
})

test("les octets gardés sont relus : une métadonnée oubliée ou un octet abîmé ferait refuser l'image", () => {
  const strip = vi.spyOn(ImageHeader, "strip").mockImplementation((bytes) => bytes)
  expect(error(input(fixture("photo_exif.jpg")))).toEqual(["unsupported"])
  strip.mockImplementation(() => Buffer.from("damaged"))
  expect(error(input(fixture("photo.jpg")))).toEqual(["unsupported"])
})

test("aucun fichier : « blank »", () => {
  expect(error(new ProfilePhotoInput())).toEqual(["blank"])
})

test("un PDF, un texte renommé en .jpg ou un fichier vide : « unsupported », quel que soit son nom", () => {
  for (const bytes of [fixture("document.pdf"), Buffer.from("not an image"), Buffer.alloc(0)])
    expect(error(input(bytes))).toEqual(["unsupported"])
})

test("plus de 1 Mo est refusé avant toute lecture ; plus de 1024 px de côté aussi", () => {
  const read = vi.fn(() => Buffer.alloc(0))
  expect(error(new ProfilePhotoInput({ photo: { size: ProfilePhoto.MAX_BYTES + 2, read } }))).toEqual([{ code: "too_large", count: 1 }])
  expect(read).not.toHaveBeenCalled()
  expect(error(input(fixture("too_wide.png")))).toEqual([{ code: "too_wide", count: 1024 }])
})
