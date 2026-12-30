import { expect, test } from "vitest"
import { Lockout } from "../../../src/identity/entities/lockout.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const DAY = 86_400_000
const retryAfter = (failures: number, ago = 0) => Lockout.retryAfter({ failures, lastFailedAt: new Date(NOW.getTime() - ago), now: NOW })

test("4 échecs ne verrouillent pas", () => {
  expect(retryAfter(4)).toBeNull()
  expect(retryAfter(0)).toBeNull()
})

test("le 5e échec verrouille jusqu'à la récupération assistée, quel que soit le temps écoulé", () => {
  expect(retryAfter(5)).toBe("until_recovery")
  expect(retryAfter(5, 30 * DAY)).toBe("until_recovery")
  expect(retryAfter(25)).toBe("until_recovery")
})

test("une récupération remet le compteur à zéro : plus d'échec, plus de verrou", () => {
  expect(retryAfter(0, 60_000)).toBeNull()
})

test("signale le franchissement exact du seul palier", () => {
  expect([4, 5, 6, 10].map(Lockout.isTierReached)).toEqual([false, true, false, false])
})
