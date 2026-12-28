import { expect, test } from "vitest"
import { ClassroomNumbering } from "../../../src/classroom/entities/classroom-numbering.ts"

test("le préfixe est celui du barème : niveau, puis série s'il y en a une", () => {
  expect(ClassroomNumbering.prefix({ levelName: "6ème", seriesName: null })).toBe("6ème")
  expect(ClassroomNumbering.prefix({ levelName: "Tle", seriesName: "A1" })).toBe("Tle A1")
})

test("le nom suivant prend le plus grand numéro du préfixe, plus un, même s'il manque un numéro", () => {
  const taken = new Set(["Tle D 1", "Tle D 3", "Tle A1 7", "6ème 9", "Tle D bilingue"])
  expect(["Tle D", "Tle A1", "Tle A2"].map((prefix) => ClassroomNumbering.nextName({ prefix, taken }))).toEqual([
    "Tle D 4",
    "Tle A1 8",
    "Tle A2 1",
  ])
})

test("un préfixe qui en contient un autre ne le trouble pas, ni les caractères spéciaux", () => {
  const taken = ["Tle A1 2", "1ère (bis) 3"]
  expect(ClassroomNumbering.nextName({ prefix: "Tle A", taken })).toBe("Tle A 1")
  expect(ClassroomNumbering.nextName({ prefix: "1ère (bis)", taken })).toBe("1ère (bis) 4")
})

test.each([
  [["6ème 2", "6ème 10", "6ème bilingue", "6ème 9"], "6ème 10"],
  [["6ème bilingue", "6ème 1"], "6ème 1"],
  [["6ème a", "6ème b"], "6ème b"],
  [[], null],
])("la dernière de %j est %s : numéro final, un nom sans numéro passant avant la première", (names, expected) => {
  expect(ClassroomNumbering.last({ names })).toBe(expected)
})

test.each([
  ["6ème", "  A ", "6ème A"],
  ["Tle D", "Excellence   2", "Tle D Excellence 2"],
  ["6ème", null, "6ème "],
])("le nom complet de %s et %j est « %s »", (prefix, suffix, expected) => {
  expect(ClassroomNumbering.fullName({ prefix, suffix })).toBe(expected)
})

test.each([
  ["6ème 3", "6ème", "3"],
  ["Tle D Excellence 2", "Tle D", "Excellence 2"],
  ["Tle C 3", "Tle D", ""],
  ["Tle D", "Tle D", ""],
  ["6èmeA", "6ème", ""],
])("le suffixe de « %s » pour le préfixe « %s » est « %s »", (name, prefix, expected) => {
  expect(ClassroomNumbering.suffixOf({ name, prefix })).toBe(expected)
})
