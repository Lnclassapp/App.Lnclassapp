import { expect, test } from "vitest"
import { Pin } from "../../../src/identity/entities/pin.ts"

test("exige exactement 4 chiffres", () => {
  expect(["2468", "246", "24689", "24a8", "2468\n"].map(Pin.isValid)).toEqual([true, false, false, false, false])
})

test("refuse ce qui n'est pas une chaîne", () => {
  expect(Pin.isValid(2468)).toBe(false)
  expect(Pin.isValid(null)).toBe(false)
})
