import { expect, test } from "vitest"
import { Contact } from "../../../src/identity/entities/contact.ts"

test.each([
  ["garde un numéro à 10 chiffres valide", "0701020304", "0701020304"],
  ["retire espaces, points et tirets", "05 01.02-03 04", "0501020304"],
  ["retire le préfixe 00225 sur 15 chiffres", "00225 01 01 02 03 04", "0101020304"],
  ["retire le préfixe 225 sur 13 chiffres", "+225 07 01 02 03 04", "0701020304"],
  ["refuse un opérateur inconnu", "0801020304", null],
  ["refuse un numéro trop court", "070102030", null],
  ["refuse un numéro absent", null, null],
])("%s", (_, raw, expected) => {
  expect(Contact.normalize(raw)).toBe(expected)
})

test("masque un numéro : seuls les deux premiers et les deux derniers chiffres se lisent (ADR-0062)", () => {
  expect(Contact.mask("0102030445")).toBe("01 •• •• •• 45")
})

test("ne masque rien d'absent", () => {
  expect(Contact.mask(null)).toBeNull()
  expect(Contact.mask("")).toBeNull()
})
