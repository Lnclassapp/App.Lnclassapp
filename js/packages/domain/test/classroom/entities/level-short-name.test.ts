import { expect, test } from "vitest"
import { LevelShortName } from "../../../src/classroom/entities/level-short-name.ts"

test.each([
  ["6ème", null, "6e"],
  ["3ème", null, "3e"],
  ["2nde", "A", "2de A"],
  ["1ère", "D", "1re D"],
  ["Tle", "D", "Tle D"],
  ["Tle", null, "Tle"],
  ["CP2", "B", "CP2 B"],
])("%s et la série %s donnent « %s »", (level, series, expected) => {
  expect(LevelShortName.for({ level, series })).toBe(expected)
})
