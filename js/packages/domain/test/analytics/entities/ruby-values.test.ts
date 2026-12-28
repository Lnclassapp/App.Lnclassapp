import { expect, test } from "vitest"
import { parseIsoDate } from "../../../src/analytics/entities/iso-date.ts"
import { round } from "../../../src/analytics/entities/rounding.ts"
import { RubyRandom } from "../../../src/analytics/entities/ruby-random.ts"
import { range } from "../fakes.ts"

// Valeurs relevées sur Ruby 3.3 : Array#shuffle, Float#round et Date.iso8601 n'ont pas d'équivalent exact en JavaScript.
test.each([
  [2461387, [8, 3, 6, 10, 11, 5, 1, 0, 2, 7, 4, 9], [1, 3, 0, 2, 4]],
  [2461394, [2, 1, 3, 7, 5, 11, 0, 10, 9, 8, 4, 6], [4, 3, 2, 0, 1]],
])("le mélange de graine %i est celui de Ruby, appel après appel", (seed, twelve, five) => {
  const random = new RubyRandom(seed)
  expect(random.shuffle(range(0, 11))).toEqual(twelve)
  expect(random.shuffle(["a", "b", "c"])).toEqual(["c", "a", "b"])
  expect(random.shuffle(range(0, 4))).toEqual(five)
})

test.each([
  [2.675, 2, 2.68],
  [0.285, 2, 0.29],
  [1.005, 2, 1.01],
  [5.015, 2, 5.02],
  [1.255, 2, 1.26],
  [33.35, 1, 33.4],
  [0.15, 1, 0.2],
  [0.25, 1, 0.3],
  [0.35, 1, 0.4],
  [1.15, 1, 1.2],
  [-2.5, 0, -3],
  [2.5, 0, 3],
  [0.49999999999999994, 0, 0],
])("%d arrondi à %i décimale(s) vaut %d", (value, digits, expected) => {
  expect(round(value, digits)).toBe(expected)
})

test.each([
  ["2026-11-01", ["2026-11", "26-11-01", "20261101", "2026-305", "2026305", "26-305", " 2026-11-01 ", "2026-11-01T99:99"]],
  ["2026-11-01", ["2026-11-01T10:00:00.5+01:00", "20261101T1000", "202611011000", "+2026-11-01", "2026-11T10:00"]],
  ["2026-11-30", ["2026-W49-1", "2026W491", "26-W49-1", "26W491"]],
  ["1970-01-01", ["70-01-01"]],
  ["2026-12-28", ["2026-W53-1"]],
  ["2026-01-04", ["2026-W01-7"]],
  ["2024-12-31", ["2024366"]],
  ["2026-01-01", ["2026-", "2026--01"]],
])("la date %s se lit comme Date.iso8601", (date, texts) => {
  for (const text of texts) expect(parseIsoDate(text), text).toBe(date)
})

test.each([
  ["2026-w49-0", "2026-W54-1", "2026-11-01 10:00", "2026-1-1", "2026-366", "2026-13", "202611", "2026-11-1", "2026", "", "2026-11-01Z"],
  ["20261101T10", "2026-000", "2026-11-00", "2026-02-29", "2026-W-1", "2026-11-01t1000z", "20261101 1000", null, 20261101, ["2026-11-01"]],
])("une date refusée par Ruby est illisible (%#)", (...values) => {
  for (const value of values) expect(parseIsoDate(value), String(value)).toBeNull()
})
