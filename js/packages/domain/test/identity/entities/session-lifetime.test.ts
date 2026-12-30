import { expect, test } from "vitest"
import { SessionLifetime } from "../../../src/identity/entities/session-lifetime.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const ago = (ms: number) => new Date(NOW.getTime() - ms)

test.each([
  ["un élève actif n'expire jamais par ancienneté", "student", 200 * DAY, 29 * DAY, false],
  ["un élève expire après 30 jours d'inactivité", "student", 30 * DAY, 30 * DAY, true],
  ["l'équipe tient 11 h", "team", 11 * HOUR, 0, false],
  ["l'équipe expire après 12 h d'ancienneté", "team", 12 * HOUR, 0, true],
  ["la direction expire après 12 h d'ancienneté", "school_admin", 13 * HOUR, 0, true],
])("%s", (_, role, age, idle, expired) => {
  expect(SessionLifetime.isExpired({ role, createdAt: ago(age), lastSeenAt: ago(idle), now: NOW })).toBe(expired)
})

test("la dernière visite n'est réécrite que toutes les 5 minutes", () => {
  expect(SessionLifetime.isTouchDue({ lastSeenAt: ago(4 * MINUTE), now: NOW })).toBe(false)
  expect(SessionLifetime.isTouchDue({ lastSeenAt: ago(5 * MINUTE), now: NOW })).toBe(true)
})
