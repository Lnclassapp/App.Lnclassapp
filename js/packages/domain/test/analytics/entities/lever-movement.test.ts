import { expect, test } from "vitest"
import { type Lever, LeverMovement, type LeverUnit } from "../../../src/analytics/entities/lever-movement.ts"

const lever = (key: string, current: number | null, previous: number | null, unit?: LeverUnit): Lever => ({
  key,
  current,
  previous,
  ...(unit && { unit }),
})

test("seules les variations de plus de 10 % comptent, la plus ample d'abord", () => {
  const moves = LeverMovement.top([
    lever("activated", 111, 100),
    lever("retention", 50, 100),
    lever("teachers", 110, 100),
    lever("classes", 130, 100),
  ])
  expect(moves.map(({ key, direction, change }) => [key, direction, change])).toEqual([
    ["retention", "down", -50],
    ["classes", "up", 30],
    ["activated", "up", 11],
  ])
})

test("trois lignes au plus", () => {
  expect(LeverMovement.top(["a", "b", "c", "d"].map((key) => lever(key, 200, 100)))).toHaveLength(3)
})

test.each([
  [50, 40, { unit: "points", points: 10, direction: "up", change: 25 }],
  [40, 50, { unit: "points", points: -10, direction: "down", change: -20 }],
] as const)("un taux se dit en points : %i contre %i", (current, previous, expected) => {
  expect(LeverMovement.top([lever("retention", current, previous, "points")])).toEqual([{ key: "retention", ...expected }])
})

test("un compte se dit en pour cent, sans points", () => {
  expect(LeverMovement.top([lever("teachers", 120, 100)])).toMatchObject([{ unit: "percent", points: null }])
})

test("un taux qui bouge de moins d'un demi-point n'est pas une ligne", () => {
  expect(LeverMovement.top([lever("retention", 4.4, 4, "points")])).toEqual([])
  expect(LeverMovement.top([lever("retention", 4.5, 4, "points")])).toHaveLength(1)
})

test("un levier sans base ou sans valeur est ignoré", () => {
  expect(LeverMovement.top([lever("a", 10, 0), lever("b", null, 10), lever("c", 10, null)])).toEqual([])
})
