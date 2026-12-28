import { expect, test } from "vitest"
import { MaskedContact } from "../../../src/identity/entities/masked-contact.ts"

test("cache les chiffres 6 à 8 et groupe le reste par deux", () => {
  expect(MaskedContact.of("0584285885")).toBe("05 84 2• •• 85")
  expect(MaskedContact.of("0701020304")).toBe("07 01 0• •• 04")
})

test.each([null, "", "070102030", "07010203040", "07 01 02 03 04", "07010203ab"])("aucun masque sans dix chiffres : %o", (raw) => {
  expect(MaskedContact.of(raw)).toBeNull()
})

test("lastTwo donne les deux derniers chiffres pour l'étiquette accessible", () => {
  expect(MaskedContact.lastTwo("0584285885")).toBe("85")
  expect(MaskedContact.lastTwo("12")).toBeNull()
})
