import { createHash } from "node:crypto"
import { describe, expect, test } from "vitest"
import { answerShuffle, railsJson, rubyShuffle } from "../src/index.ts"
import { vectors } from "./vectors.ts"

const upTo = (size: number) => Array.from({ length: size }, (_, i) => i + 1)

describe("JSON de Rails", () => {
  test("même texte et même empreinte, clés numériques, accents et émojis compris", () => {
    expect(railsJson(vectors.json.value)).toBe(vectors.json.text)
    expect(createHash("sha256").update(railsJson(vectors.json.value)).digest("hex").slice(0, 16)).toBe(vectors.json.digest)
  })

  test("un nombre que Ruby écrirait autrement est refusé, jamais mal écrit", () => {
    for (const value of [1e-5, 1e16, 2 ** 53, Number.NaN, Number.POSITIVE_INFINITY, -0])
      expect(() => railsJson({ value })).toThrow(RangeError)
    expect(railsJson([0, -3, 0.25, 0.0001, 123456.75])).toBe("[0,-3,0.25,0.0001,123456.75]")
  })
})

describe("mélange de Ruby", () => {
  test(`${vectors.shuffles.length} graines, de 0 à plus de 64 bits, négatives comprises`, () => {
    for (const { seed, size, out } of vectors.shuffles) expect({ seed, out: rubyShuffle(upTo(size), BigInt(seed)) }).toEqual({ seed, out })
  })

  test("plus de 624 tirages", () => {
    expect(rubyShuffle(upTo(1000), 42)).toEqual(vectors.big_shuffle)
  })

  test("l'ordre d'affichage ne montre jamais la solution", () => {
    for (const { session, question, ids, avoid, out } of vectors.answers)
      expect(answerShuffle(BigInt(session), question, ids, avoid)).toEqual(out)
    expect(
      vectors.answers.some(({ session, question, ids, out }) => answerShuffle(BigInt(session), question, ids).join() !== out.join()),
    ).toBe(true)
  })
})
