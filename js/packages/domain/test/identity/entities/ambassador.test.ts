import { expect, test } from "vitest"
import { Ambassador } from "../../../src/identity/entities/ambassador.ts"

test("CP-15 : ambassadeur à partir de 3 filleuls (ADR-0063)", () => {
  expect(Ambassador.THRESHOLD).toBe(3)
  expect(Ambassador.isAmbassador({ referredCount: 2 })).toBe(false)
  expect(Ambassador.isAmbassador({ referredCount: 3 })).toBe(true)
})
