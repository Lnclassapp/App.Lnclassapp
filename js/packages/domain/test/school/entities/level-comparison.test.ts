import { expect, test } from "vitest"
import { LevelComparison } from "../../../src/school/entities/level-comparison.ts"

const weakest = (...rows: [slug: string, submitted: number, expected: number][]) =>
  LevelComparison.weakestSlug(rows.map(([slug, submitted, expected]) => ({ slug, submitted, expected })))

test("le plus faible est la plus basse part de devoirs rendus, au rapport exact, pas au compte", () => {
  expect(weakest(["6eme", 9, 10], ["3eme", 2, 40], ["tle", 30, 100])).toBe("3eme")
})

test("à égalité, le premier niveau reçu", () => {
  expect(weakest(["6eme", 1, 2], ["3eme", 2, 4])).toBe("6eme")
})

test("un niveau sans devoir attendu ne se compare pas", () => {
  expect(weakest(["6eme", 0, 0], ["5eme", 9, 10], ["3eme", 5, 10])).toBe("3eme")
})

test("sous deux niveaux comparables, aucun plus faible", () => {
  expect(weakest(["6eme", 1, 10])).toBeNull()
  expect(weakest(["6eme", 1, 10], ["3eme", 0, 0])).toBeNull()
  expect(weakest()).toBeNull()
})
