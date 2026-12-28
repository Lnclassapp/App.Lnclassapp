import { expect, test } from "vitest"
import { PinRecoveryCode, type PinRecoveryCodeFields } from "../../../src/identity/entities/pin-recovery-code.ts"

const NOW = new Date("2026-09-25T12:00:00Z")
const after = (ms: number) => new Date(NOW.getTime() + ms)
const code = (overrides: Partial<PinRecoveryCodeFields> = {}) =>
  new PinRecoveryCode({ id: 1, userId: 2, codeDigest: "d", expiresAt: after(60_000), ...overrides })

test("génère 8 chiffres", () => {
  expect(PinRecoveryCode.generate()).toMatch(/^\d{8}$/)
  expect(PinRecoveryCode.TTL).toBe(900_000)
})

test("un code frais est utilisable", () => {
  expect(code().status({ now: NOW })).toBe("usable")
  expect(code().failedAttempts).toBe(0)
})

test("un code périmé est expiré", () => {
  expect(code({ expiresAt: NOW }).status({ now: NOW })).toBe("expired")
})

test("un code utilisé, révoqué ou épuisé est révoqué, même périmé", () => {
  expect(code({ usedAt: NOW }).status({ now: NOW })).toBe("revoked")
  expect(code({ revokedAt: NOW }).status({ now: NOW })).toBe("revoked")
  expect(code({ failedAttempts: 5, expiresAt: after(-3_600_000) }).status({ now: NOW })).toBe("revoked")
  expect(code({ failedAttempts: 4 }).status({ now: NOW })).toBe("usable")
})
