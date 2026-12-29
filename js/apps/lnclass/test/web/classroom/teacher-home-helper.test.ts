import { describe, expect, it } from "vitest"
import { smsShareUrl, whatsappUrl } from "#web/lib/share.ts"
import {
  classroomSigle,
  courseLevelPastilles,
  levelCataloguePath,
  levelIcon,
  overdueWhen,
  weekReturns,
} from "#web/screens/classroom/teacher-home-helper.ts"

describe("le sigle d'une classe", () => {
  it.each([
    ["Tle D", "Tle", "TD"],
    ["2nde C", "2nde", "2C"],
    ["1ère D", "1ère", "1D"],
    ["1re A 1", "1ère", "1A1"],
    ["Tle A 2", "Tle", "TA2"],
    ["Tle D 1", "Tle", "TD1"],
    ["3ème 1", "3ème", "3e1"],
    ["6ème", "6ème", "6e"],
    ["Tle D1", "Tle", "TD1"],
    ["1ère A2", "1ère", "1A2"],
    ["6ème A", "6ème", "6A"],
    ["Classe", null, "Cl"],
  ])("%s → %s", (name, level, sigle) => expect(classroomSigle(name, level)).toBe(sigle))

  it("deux classes de même niveau et série n'ont jamais le même", () => {
    const names = ["1ère A 1", "1ère A 2", "1ère D", "Tle A 1", "Tle A 2", "Tle D", "3ème 1", "3ème 2"]
    expect(new Set(names.map((name) => classroomSigle(name, name.split(" ")[0] ?? null))).size).toBe(names.length)
  })
})

it("huit pastilles au plus, « Inviter », « Révisions » et « Plus » comprises", () => {
  const levels = (count: number) => Array.from({ length: count }, (_, index) => index)
  const shown = (count: number, fixed?: number) => {
    const [rows, more] = courseLevelPastilles(levels(count), fixed === undefined ? {} : { fixed })
    expect(rows).toEqual(levels(rows.length))
    return [rows.length, more]
  }
  expect([shown(7), shown(8), shown(0)]).toEqual([
    [7, false],
    [6, true],
    [0, false],
  ])
  expect([shown(6, 2), shown(7, 2), shown(8, 0), shown(9, 0)]).toEqual([
    [6, false],
    [5, true],
    [8, false],
    [7, true],
  ])
})

it("une icône par niveau, que ses séries partagent", () => {
  const icons = ["6eme", "5eme", "4eme", "3eme", "2nde", "1ere", "tle", "autre", null].map(levelIcon)
  expect(icons).toEqual([
    "pencil",
    "ruler",
    "calculator",
    "trophy",
    "book-open",
    "light-bulb",
    "academic-cap",
    "academic-cap",
    "academic-cap",
  ])
})

it("« échu lundi » jusqu'à 7 jours, la date au-delà", () => {
  const on = "2026-12-09"
  expect(["2026-12-07", "2026-12-02", "2026-12-01"].map((due) => overdueWhen(due, on))).toEqual([
    "échu lundi",
    "échu mercredi",
    "échu le 1 déc.",
  ])
})

it("le catalogue d'un niveau, de sa série et de sa seule matière ; sans rien, tout le catalogue", () => {
  expect(levelCataloguePath("tle", "d", "svt")).toBe("/courses?level=tle&material=svt&series=d")
  expect(levelCataloguePath("3eme", null, null)).toBe("/courses?level=3eme")
  expect(levelCataloguePath(null, null, null)).toBe("/courses")
})

it("les copies de la semaine s'ajoutent par classe", () => {
  const row = (classroomPublicId: string, done: number, present: number) => ({ classroomPublicId, done, present })
  expect(Object.fromEntries(weekReturns([row("a", 2, 4), row("b", 0, 5), row("a", 1, 4)]))).toEqual({ a: [3, 8], b: [0, 5] })
  expect(weekReturns([]).size).toBe(0)
})

it("CP-05, CP-08 : WhatsApp et SMS s'ouvrent avec le message", () => {
  expect(whatsappUrl("Bonjour ! https://x.test/e/k7m4qz?ref=ab")).toBe(
    "https://wa.me/?text=Bonjour%20%21%20https%3A%2F%2Fx.test%2Fe%2Fk7m4qz%3Fref%3Dab",
  )
  expect(smsShareUrl("L'école")).toBe("sms:?body=L%27%C3%A9cole")
})
