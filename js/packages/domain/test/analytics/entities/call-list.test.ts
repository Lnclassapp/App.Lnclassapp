import { expect, test } from "vitest"
import { CallList, type CallListEntry } from "../../../src/analytics/entities/call-list.ts"
import { range, usage } from "../fakes.ts"

const MONDAY = "2026-12-07"
const people = (from: number, to: number) => range(from, to).map((id) => usage(id))
const candidates = (heavy = people(1, 20), recent = people(21, 40), dropped = people(41, 60)) => ({ heavy, new: recent, dropped })
const draw = (pools: Parameters<typeof CallList.draw>[0]["candidates"], weekMonday = MONDAY) =>
  CallList.draw({ candidates: pools, weekMonday })
const ids = (list: CallListEntry[]) => list.map((entry) => entry.usage.userId)
const count = (list: CallListEntry[], reason: string) => list.filter((entry) => entry.reason === reason).length

test("dix personnes : quatre gros utilisateurs, trois nouveaux, trois décrocheurs", () => {
  const list = draw(candidates())
  expect([count(list, "heavy"), count(list, "new"), count(list, "dropped")]).toEqual([4, 3, 3])
  expect(new Set(ids(list)).size).toBe(10)
})

test("le tirage est le même toute la semaine et change avec le lundi", () => {
  expect(draw(candidates())).toEqual(draw(candidates()))
  expect(ids(draw(candidates()))).not.toEqual(ids(draw(candidates(), "2026-12-14")))
})

test("une personne qui a deux raisons est listée une fois", () => {
  const list = draw(candidates([usage(1), ...people(2, 10)], [usage(1), ...people(11, 20)], people(21, 30)))
  expect(ids(list).filter((id) => id === 1)).toHaveLength(1)
  expect(list).toHaveLength(10)
})

test("une raison qui manque est complétée par les autres", () => {
  const list = draw(candidates(people(1, 20), [], people(41, 60)))
  expect(list).toHaveLength(10)
  expect(count(list, "heavy")).toBeGreaterThanOrEqual(4)
  expect(count(list, "new")).toBe(0)
})

test("moins de dix candidats : tous, une fois ; aucun candidat : une liste vide", () => {
  expect(draw(candidates(people(1, 2), people(3, 3), []))).toHaveLength(3)
  expect(draw(candidates([], [], []))).toEqual([])
})

// Tirages relevés sur Ruby (Random.new(lundi.jd), Array#shuffle) : la même liste avant et après la bascule.
test.each([
  [MONDAY, people(1, 50), people(40, 60), people(61, 63), [51, 34, 63, 43, 61, 48, 7, 49, 39, 62]],
  ["2026-12-14", people(1, 5), [], people(61, 90), [4, 65, 2, 61, 5, 81, 69, 1, 77, 3]],
])("la liste du %s est celle de Rails", (monday, heavy, recent, dropped, expected) => {
  expect(ids(draw(candidates(heavy, recent, dropped), monday))).toEqual(expected)
})
