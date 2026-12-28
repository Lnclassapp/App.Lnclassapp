import { expect, test } from "vitest"
import { InviteCode } from "../../../src/classroom/entities/invite-code.ts"
import { JoinCode } from "../../../src/classroom/entities/join-code.ts"
import { seededRandom } from "./seeded-random.ts"

test("8 symboles de l'alphabet des codes de classe", () => {
  expect(InviteCode.LENGTH).toBe(8)
  expect(InviteCode.ALPHABET).toEqual(JoinCode.SYMBOLS)
  const codes = Array.from({ length: 50 }, (_, seed) => InviteCode.generate({ random: seededRandom(seed) }))
  expect(codes.filter((code) => code.length !== 8 || !InviteCode.isValid(code))).toEqual([])
  expect(InviteCode.isValid(InviteCode.generate())).toBe(true)
})

test("génération pure : même tirage, même code", () => {
  const generate = () => InviteCode.generate({ random: seededRandom(1) })
  expect(generate()).toBe(generate())
})

test("le format est celui de la contrainte en base", () => {
  expect(InviteCode.FORMAT.source).toBe("^[a-hjkmnp-z2-9]{8}$")
  const refused = ["k7m4q2z", "k7m4q2zzz", "k7m4q2z0", "k7m4q2z1", "K7M4Q2ZZ", "k7i4q2zz", "k7m4q2zz\n", null]
  expect(refused.filter((code) => InviteCode.isValid(code))).toEqual([])
})

test.each([
  [" K7M4 q2zz\n", "k7m4q2zz"],
  ["  ", null],
  [null, null],
])("%j se normalise en %j", (raw, expected) => {
  expect(InviteCode.normalize(raw)).toBe(expected)
})
