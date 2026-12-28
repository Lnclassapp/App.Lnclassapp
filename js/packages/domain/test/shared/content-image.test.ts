import { expect, test } from "vitest"
import { ContentImage } from "../../src/shared/content-image.ts"

test("plafonds", () => {
  const { MAX_BYTES, MAX_SIDE, MAX_PER_ESSENTIAL, ALT_MAX } = ContentImage
  expect([MAX_BYTES, MAX_SIDE, MAX_PER_ESSENTIAL, ALT_MAX]).toEqual([307_200, 1200, 30, 150])
  expect(ContentImage.CONTENT_TYPES).toEqual(["image/jpeg", "image/png", "image/webp"])
})

test("un texte de remplacement fait d'espaces n'en est pas un", () => {
  const hasAlt = (alt?: string) => new ContentImage(alt === undefined ? { publicId: "p" } : { publicId: "p", alt }).hasAlt
  expect([hasAlt("Une pile"), hasAlt("  "), hasAlt()]).toEqual([true, false, false])
})
