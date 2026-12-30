import { expect, test } from "vitest"
import { NaturalKey, strip, transliterate } from "../../src/shared/natural-key.ts"

test("squish, minuscules et sans accents", () => {
  expect(NaturalKey.normalize("Lycée  Moderne")).toBe("lycee moderne")
  expect(NaturalKey.normalize(" LYCEE   Moderne ")).toBe(NaturalKey.normalize("lycée moderne"))
  expect(NaturalKey.normalize("  Génétique   et HÉRÉDITÉ ")).toBe("genetique et heredite")
  expect(NaturalKey.normalize(null)).toBe("")
})

test("compact : sans aucun espace, en plus", () => {
  expect(NaturalKey.compact(" Génétique  HUMAINE ")).toBe("genetiquehumaine")
  expect(NaturalKey.compact("Génétique humaine")).toBe(NaturalKey.compact("genetiquehumaine"))
})

// Les réponses du vrai Ruby.
test.each([
  ["æ, œ et ß se déplient", "É Œuvre ßẞ Þórr Ŋ ŉ Ĳ Æ", "e oeuvre ssss thorr ng 'n ij ae"],
  ["un accent décomposé est d'abord recomposé", "e\u0301 A\u030a", "e a"],
  ["un accent sans lettre composée devient ?", "x\u0301", "x?"],
  ["tout autre caractère devient un seul ?", "’ « ½ ÷ ſ ﬁ ａ 日 😀", "? ? ? ? ? ? ? ? ?"],
])("translittérer : %s", (_, text, expected) => {
  expect(NaturalKey.normalize(text)).toBe(expected)
})

test("translittérer garde la casse ; Æ et Œ suivent la règle française de rails-i18n", () => {
  expect(transliterate("Œuvre ÉÇ Æ ẞ")).toBe("Oeuvre EC Ae SS")
})

test("strip retire les espaces ASCII et l'octet nul, pas l'insécable ; squish, lui, connaît ceux d'Unicode", () => {
  expect(strip("\0 \ta\u00a0 \n")).toBe("a\u00a0")
  expect(NaturalKey.normalize("\u00a0a\u2003 b\u0085")).toBe("a b")
})
