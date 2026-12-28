import { expect, test } from "vitest"
import { ContentRules } from "../../../src/analytics/entities/content-rules.ts"

test("les seuils sont 20 séances et 30 %", () => {
  expect(ContentRules).toMatchObject({ MIN_SESSIONS: 20, WEAK_CORRECT_PERCENT: 30, HIGH_ABANDONMENT_PERCENT: 30 })
})

test.each([
  [1, 8, 12.5],
  [3, 10, 30],
  [3, 0, null],
])("le taux de %i sur %i est %j", (part, whole, rate) => {
  expect(ContentRules.rate(part, whole)).toBe(rate)
})

test("sous 30 % de réussite c'est bas, 30 juste ou sans mesure non", () => {
  expect([29.9, 30, null].map(ContentRules.isLowCorrectRate)).toEqual([true, false, false])
})

test("au-dessus de 30 % d'abandon c'est haut, 30 juste ou sans mesure non", () => {
  expect([30.1, 30, null].map(ContentRules.isHighAbandonmentRate)).toEqual([true, false, false])
})

test.each([
  ["19 séances ne suffisent pas", 19, 0, 100, false],
  ["20 suffisent", 20, 0, 0, true],
  ["peu de réussite", 20, 29, 10, true],
  ["trop d'abandons", 20, 80, 31, true],
  ["les deux taux sur la borne", 20, 30, 30, false],
  ["sans réussite mesurée", 20, null, 0, false],
])("exercice à corriger : %s", (_title, sessions, correctRate, abandonmentRate, weak) => {
  expect(ContentRules.isWeak({ sessions, correctRate, abandonmentRate })).toBe(weak)
})

test.each([
  ["abandoned", null, true],
  ["completed", 29, true],
  ["completed", 30, false],
  ["started", null, false],
])("une séance %s à %j est perdue : %s", (status, scorePercent, lost) => {
  expect(ContentRules.isLostSession({ status, scorePercent })).toBe(lost)
})
