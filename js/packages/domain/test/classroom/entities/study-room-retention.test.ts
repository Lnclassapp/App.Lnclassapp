import { expect, test } from "vitest"
import { StudyRoomRetention } from "../../../src/classroom/entities/study-room-retention.ts"

test.each([
  ["2026-12-08T15:30:00Z", "2026-09-01T00:00:00Z"],
  ["2027-08-31T23:59:59Z", "2026-09-01T00:00:00Z"],
  ["2027-09-01T00:00:00Z", "2027-09-01T00:00:00Z"],
])("le %s, la limite est le %s : le 1er septembre de l'année en cours", (now, expected) => {
  expect(StudyRoomRetention.cutoff(new Date(now))).toEqual(new Date(expected))
})

test("une séance est gardée jusqu'à la fin de son année scolaire", () => {
  const endsAt = new Date("2027-06-20T10:00:00Z")
  expect(StudyRoomRetention.isExpired(endsAt, new Date("2027-08-31T23:59:59Z"))).toBe(false)
  expect(StudyRoomRetention.isExpired(endsAt, new Date("2027-09-01T00:00:00Z"))).toBe(true)
})
