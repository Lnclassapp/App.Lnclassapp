import { expect, test } from "vitest"
import { ReminderHours } from "../../../src/communication/entities/reminder-hours.ts"
import { TeacherReminder } from "../../../src/communication/entities/teacher-reminder.ts"

test.each([
  ["9 h 59", "2026-11-18T09:59:59Z", null],
  ["10 h", "2026-11-18T10:00:00Z", 10],
  ["10 h 45, un passage en retard", "2026-11-18T10:45:00Z", 10],
  ["11 h", "2026-11-18T11:00:00Z", null],
  ["14 h", "2026-11-18T14:00:00Z", 14],
  ["15 h", "2026-11-18T15:00:00Z", null],
  ["19 h 59", "2026-11-18T19:59:59Z", 19],
  ["20 h", "2026-11-18T20:00:00Z", null],
])("le rappel de l'enseignant part à 10 h, 14 h et 19 h, dans l'heure : %s", (_, time, hour) => {
  const slot = TeacherReminder.slotAt(new Date(time))
  expect(slot?.hour ?? null).toBe(hour)
  if (slot) expect(slot.endsAt).toEqual(new Date(Date.UTC(2026, 10, 18, slot.hour + 1)))
})

test("trois créneaux par jour, tous dans les heures où un rappel peut partir", () => {
  expect(TeacherReminder.HOURS).toEqual([10, 14, 19])
  for (const hour of TeacherReminder.HOURS) expect(ReminderHours.isOpen(new Date(Date.UTC(2026, 10, 18, hour, 59)))).toBe(true)
})
