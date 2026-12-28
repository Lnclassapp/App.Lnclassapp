import { expect, test } from "vitest"
import { SchoolCode } from "../../../src/school/entities/school-code.ts"

/** Un tirage répétable, comme Random.new(seed). */
const seeded = (seed: number) => {
  let state = seed
  return (max: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return Math.floor((state / 2 ** 32) * max)
  }
}

test("6 symboles parmi 32 : lettres sans i ni o, chiffres de 2 à 9", () => {
  expect(new Set(SchoolCode.SYMBOLS).size).toBe(32)
  expect(["i", "o", "0", "1"].filter((symbol) => (SchoolCode.SYMBOLS as readonly string[]).includes(symbol))).toEqual([])
  expect(SchoolCode.SPACE).toBe(32 ** 6)
  const codes = Array.from({ length: 50 }, (_, seed) => SchoolCode.generate({ random: seeded(seed) }))
  expect([...codes, SchoolCode.generate()].filter((code) => !SchoolCode.isValid(code))).toEqual([])
})

test("le format refuse les caractères ambigus, les majuscules et les mauvaises longueurs", () => {
  const refused = ["k7m4q", "k7m4qz2", "k7m4q0", "k7m4q1", "k7i4qz", "k7o4qz", "K7M4QZ", "k7m-4qz", "k7m4qz\n", null]
  expect(refused.filter(SchoolCode.isValid)).toEqual([])
  expect(["k7m4qz", "abcdef", "234567"].every(SchoolCode.isValid)).toBe(true)
})

test("un ancien code de classe n'est pas un code d'établissement", () => {
  expect(SchoolCode.isValid("kfm37")).toBe(false)
})

test("tire des codes distincts hors des codes pris, et complète l'ensemble", () => {
  const first = SchoolCode.generate({ random: seeded(1) })
  const taken = new Set([first])
  const codes = SchoolCode.generateUnique({ count: 300, taken, random: seeded(1) })
  expect(new Set(codes).size).toBe(300)
  expect(taken.size).toBe(301)
  expect(codes.every(SchoolCode.isValid)).toBe(true)
  expect(codes).not.toContain(first)
})

test("refuse de tirer au-delà de l'espace libre", () => {
  expect(() => SchoolCode.generateUnique({ count: SchoolCode.SPACE + 1, taken: new Set() })).toThrow("plus assez de codes")
})

test.each([
  [" K7M-4qz ", "k7m4qz"],
  ["k7m 4 q z", "k7m4qz"],
  ["K7M - 4QZ", "k7m4qz"],
  [null, ""],
])("normalise la saisie %j en %j", (raw, code) => {
  expect(SchoolCode.normalize(raw)).toBe(code)
})

test("s'affiche en majuscules, en deux groupes de trois", () => {
  expect(SchoolCode.display("k7m4qz")).toBe("K7M-4QZ")
  expect(SchoolCode.display(null)).toBeNull()
})
