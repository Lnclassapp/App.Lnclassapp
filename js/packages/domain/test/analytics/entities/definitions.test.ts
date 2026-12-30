import { expect, test } from "vitest"
import { Definitions } from "../../../src/analytics/entities/definitions.ts"

test("inscrit le 1er à 23 h 50, un exercice terminé le 8 à 23 h active l'élève", () => {
  const signedUpAt = new Date("2026-03-01T23:50:00Z")
  const activated = (completedAt: string) => Definitions.isStudentActivated({ signedUpAt, completedAt: new Date(completedAt) })
  expect(activated("2026-03-08T23:00:00Z")).toBe(true)
  expect(activated("2026-03-09T00:00:00Z")).toBe(false)
  expect(activated("2026-03-01T23:49:59Z")).toBe(false)
})

test("un enseignant est activé avec 5 élèves distincts, pas avec 4", () => {
  expect([5, 4].map((distinctStudents) => Definitions.isTeacherActivated({ distinctStudents }))).toEqual([true, false])
})

test("actif en semaine 2 : au moins un jour entre J8 et J14", () => {
  const days = ["2026-03-05", "2026-03-08", "2026-03-09", "2026-03-15", "2026-03-16"]
  expect(days.map((activeOn) => Definitions.isActiveWeek2({ signedUpOn: "2026-03-01", activeOn }))).toEqual([
    false,
    false,
    true,
    true,
    false,
  ])
})

test("k : inscriptions par parrainage sur inscrits, null sans inscrit", () => {
  expect(Definitions.k({ referralSignups: 42, signups: 100 })).toBe(0.42)
  expect(Definitions.k({ referralSignups: 3, signups: 0 })).toBeNull()
})

test("la part avec carte est un pourcentage des élèves actifs, null sans actif", () => {
  expect(Definitions.cardShare({ carded: 9, active: 50 })).toBe(18)
  expect(Definitions.cardShare({ carded: 0, active: 0 })).toBeNull()
})

test("un taux a une décimale, null sur un ensemble vide", () => {
  expect([Definitions.rate(3, 10), Definitions.rate(1, 3), Definitions.rate(0, 0)]).toEqual([30, 33.3, null])
})

test("le revenu : activations moins annulations du mois", () => {
  expect(Definitions.netRevenue({ activatedXof: 20_000, cancelledXof: 0 })).toBe(20_000)
  expect(Definitions.netRevenue({ activatedXof: 0, cancelledXof: 10_000 })).toBe(-10_000)
})
