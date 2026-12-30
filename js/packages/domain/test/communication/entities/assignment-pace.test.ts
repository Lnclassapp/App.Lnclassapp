import { expect, test } from "vitest"
import { AssignmentPace } from "../../../src/communication/entities/assignment-pace.ts"
import { utc } from "../fakes.ts"

const open = (now: Date, { today = 0, yesterday = 0, lastSentAt = null as Date | null } = {}) =>
  AssignmentPace.isOpen({ now, today, yesterday, lastSentAt })

test("la première notification d'exercices du jour part tout de suite, même la nuit", () => {
  expect([open(utc(2026, 11, 18, 14)), open(utc(2026, 11, 18, 2))]).toEqual([true, true])
})

test("deux heures au moins séparent deux notifications d'exercices", () => {
  const lastSentAt = utc(2026, 11, 18, 10)

  expect(open(utc(2026, 11, 18, 11, 59), { today: 1, lastSentAt })).toBe(false)
  expect(open(utc(2026, 11, 18, 12), { today: 1, lastSentAt })).toBe(true)
})

test("trois par jour, pas une de plus", () => {
  const lastSentAt = utc(2026, 11, 18, 8)

  expect(open(utc(2026, 11, 18, 14), { today: 2, lastSentAt })).toBe(true)
  expect(open(utc(2026, 11, 18, 14), { today: 3, lastSentAt })).toBe(false)
})

test("le reste d'une journée pleine part à 6 h le lendemain, pas à minuit", () => {
  const after = { yesterday: 3, lastSentAt: utc(2026, 11, 17, 15) }

  expect(open(utc(2026, 11, 18, 5, 59), after)).toBe(false)
  expect(open(utc(2026, 11, 18, 6), after)).toBe(true)
  expect(open(utc(2026, 11, 18, 22), after)).toBe(true)
})

test("ce que la cadence retient le soir part à 6 h le lendemain, pas après minuit", () => {
  // « Un » part à 22 h 30 ; « Deux », donné à 22 h 45, attend.
  const lastSentAt = utc(2026, 11, 17, 22, 30)

  expect(open(utc(2026, 11, 17, 22, 45), { today: 1, lastSentAt })).toBe(false)
  expect(open(utc(2026, 11, 18, 0, 30), { yesterday: 1, lastSentAt })).toBe(false)
  expect(open(utc(2026, 11, 18, 5, 59), { yesterday: 1, lastSentAt })).toBe(false)
  expect(open(utc(2026, 11, 18, 6), { yesterday: 1, lastSentAt })).toBe(true)
})

test("un seul envoi par nuit : après un premier exercice donné à 0 h 10, le suivant attend 6 h", () => {
  const lastSentAt = utc(2026, 11, 18, 0, 10)

  expect(open(utc(2026, 11, 18, 2, 10), { today: 1, lastSentAt })).toBe(false)
  expect(open(utc(2026, 11, 18, 6), { today: 1, lastSentAt })).toBe(true)
})

test("un premier exercice donné la nuit part tout de suite si le dernier envoi date de la journée d'avant", () => {
  expect(open(utc(2026, 11, 18, 2), { yesterday: 2, lastSentAt: utc(2026, 11, 17, 20, 59) })).toBe(true)
  expect(open(utc(2026, 11, 18, 2), { lastSentAt: utc(2026, 11, 14, 22) })).toBe(true)
})
