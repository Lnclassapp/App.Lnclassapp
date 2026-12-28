import { expect, test } from "vitest"
import { JoinCode, JoinCodeExhausted } from "../../../src/classroom/entities/join-code.ts"
import { seededRandom } from "./seeded-random.ts"

test("6 symboles parmi 31, sans i, l, o, 0 ni 1", () => {
  expect(JoinCode.SYMBOLS).toHaveLength(31)
  expect(JoinCode.SYMBOLS.filter((symbol) => "ilo01".includes(symbol))).toEqual([])
  expect(JoinCode.SPACE).toBe(31 ** 6)
  const codes = Array.from({ length: 50 }, (_, seed) => JoinCode.generate({ random: seededRandom(seed) }))
  expect(codes.filter((code) => code.length !== 6 || !JoinCode.isValid(code))).toEqual([])
  expect(JoinCode.isValid(JoinCode.generate())).toBe(true)
})

test("le format est celui de la contrainte en base", () => {
  expect(JoinCode.FORMAT.source).toBe("^[a-hjkmnp-z2-9]{6}$")
  const refused = ["k7m4q", "k7m4qz2", "k7m4q0", "k7m4q1", "k7i4qz", "k7o4qz", "k7l4qz", "K7M4QZ", "k7m-4qz", null, "k7m4qz\n"]
  expect(refused.filter((code) => JoinCode.isValid(code))).toEqual([])
  expect(["k7m4qz", "234567"].every((code) => JoinCode.isValid(code))).toBe(true)
})

test.each([
  [" K7M 4q2 ", "k7m4q2"],
  ["k7m-4q2", "k7m4q2"],
  ["K 7 M 4 Q 2", "k7m4q2"],
  [null, ""],
])("la saisie %j se normalise en %j", (raw, expected) => {
  expect(JoinCode.normalize(raw)).toBe(expected)
})

test("s'affiche en majuscules, en deux groupes de trois", () => {
  expect(JoinCode.display("k7m4q2")).toBe("K7M 4Q2")
  expect(JoinCode.display(null)).toBeNull()
})

test("tire le premier code qui n'est pas pris", async () => {
  const drawn: string[] = []
  const code = await JoinCode.generateFree(async (candidate) => drawn.push(candidate) < 3, { random: seededRandom(1) })
  expect(drawn).toHaveLength(3)
  expect(code).toBe(drawn[2])
  expect(JoinCode.isValid(code)).toBe(true)
})

test("abandonne après cinq collisions", async () => {
  let tries = 0
  await expect(JoinCode.generateFree(async () => ++tries > 0)).rejects.toThrow(JoinCodeExhausted)
  expect(tries).toBe(5)
  expect(JoinCode.ATTEMPTS).toBe(5)
})
