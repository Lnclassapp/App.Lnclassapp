import { expect, test } from "vitest"
import { RosterGrade } from "../../../src/classroom/entities/roster-grade.ts"

test("les groupes, dans l'ordre du sélecteur, puis « pas encore de note »", () => {
  expect(RosterGrade.KEYS).toEqual(["0-10", "11-15", "16-20", "none"])
})

test("la note est la moyenne des meilleurs scores sur 20, arrondie comme partout ; aucune sans score", () => {
  expect(RosterGrade.gradeFor(null)).toBeNull()
  expect([0, 51.9, 52.5, 77.4, 77.5, 100].map((mean) => RosterGrade.gradeFor(mean))).toEqual([0, 10, 11, 15, 16, 20])
})

test("une note tombe dans un groupe, bornes comprises ; sans note : « none »", () => {
  expect([0, 10, 11, 15, 16, 20, null].map((grade) => RosterGrade.groupFor(grade))).toEqual([
    "0-10",
    "0-10",
    "11-15",
    "11-15",
    "16-20",
    "16-20",
    "none",
  ])
})

const counts = { "0-10": 0, "11-15": 4, "16-20": 2, none: 1 }
test.each([
  ["16-20", counts, "16-20"],
  ["0-10", counts, "0-10"],
  ["12-14", counts, "11-15"],
  [null, counts, "11-15"],
  [null, { none: 3 }, "none"],
  [null, {}, "0-10"],
])("le groupe demandé %s parmi %j donne %s", (requested, given, expected) => {
  expect(RosterGrade.selected(requested, given)).toBe(expected)
})
