import { expect, test } from "vitest"
import { BackupCodes } from "../../../src/identity/entities/backup-codes.ts"

test("génère 10 codes distincts de 10 caractères base58", () => {
  const codes = BackupCodes.generate()
  expect(new Set(codes).size).toBe(10)
  expect(codes).toHaveLength(10)
  for (const code of codes) expect(code).toMatch(/^[1-9A-HJ-NP-Za-km-z]{10}$/)
})
