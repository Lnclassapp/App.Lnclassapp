import { expect, test } from "vitest"
import { AdoptionWindow } from "../../../src/school/entities/adoption-window.ts"

const { current, previous } = AdoptionWindow.ending("2026-12-09")

test("la fenêtre courante : les 7 jours finis aujourd'hui, aujourd'hui compris", () => {
  expect([current.from, current.to]).toEqual(["2026-12-03", "2026-12-09"])
})

test("la fenêtre d'avant : les 7 jours précédents, sans trou", () => {
  expect([previous.from, previous.to]).toEqual(["2026-11-26", "2026-12-02"])
})

test("une fenêtre couvre ses deux bouts et rien au-delà", () => {
  const days = ["2026-12-02", "2026-12-03", "2026-12-09", "2026-12-10"]
  expect(days.map((day) => current.cover(day))).toEqual([false, true, true, false])
})

test("la fenêtre passe un mois et une année", () => {
  const window = AdoptionWindow.ending("2027-01-03")
  expect([window.current.from, window.previous.from]).toEqual(["2026-12-28", "2026-12-21"])
})
