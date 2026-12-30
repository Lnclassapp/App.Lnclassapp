import { expect, test } from "vitest"
import { ReminderHours } from "../../../src/communication/entities/reminder-hours.ts"

test.each([
  ["dimanche, 5 h 59", "2026-11-29T05:59:00Z", false],
  ["dimanche, 6 h", "2026-11-29T06:00:00Z", true],
  ["dimanche, midi", "2026-11-29T12:00:00Z", true],
  ["dimanche, 20 h 59", "2026-11-29T20:59:00Z", true],
  ["dimanche, 21 h", "2026-11-29T21:00:00Z", false],
  ["dimanche, 2 h", "2026-11-29T02:00:00Z", false],
  ["7 h à UTC+1, 6 h à Abidjan", "2026-11-29T07:00:00+01:00", true],
  ["6 h 59 à UTC+1, 5 h 59 à Abidjan", "2026-11-29T06:59:00+01:00", false],
])("les rappels partent de 6 h à 21 h, heure d'Abidjan : %s", (_, time, open) => {
  expect(ReminderHours.isOpen(new Date(time))).toBe(open)
})
