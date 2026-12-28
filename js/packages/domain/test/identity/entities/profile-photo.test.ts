import { expect, test } from "vitest"
import { ProfilePhoto } from "../../../src/identity/entities/profile-photo.ts"

test("trois formats, chacun avec son type, 1 Mo et 1024 px au plus", () => {
  expect(ProfilePhoto).toEqual({
    CONTENT_TYPES: { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" },
    MAX_MEGABYTES: 1,
    MAX_BYTES: 1_048_576,
    MAX_SIDE: 1024,
  })
})
