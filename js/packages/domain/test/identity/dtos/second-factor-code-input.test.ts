import { expect, test } from "vitest"
import { SecondFactorCodeInput } from "../../../src/identity/dtos/second-factor-code-input.ts"

test("accepte un code TOTP à 6 chiffres, espaces retirés", () => {
  expect(new SecondFactorCodeInput({ code: "123 456" })).toMatchObject({ isValid: true, isTotp: true, isBackupCode: false, code: "123456" })
})

test("accepte un code de secours base58", () => {
  expect(new SecondFactorCodeInput({ code: "abcDEF2345" })).toMatchObject({ isValid: true, isTotp: false, isBackupCode: true })
})

test.each([
  [null, "blank"],
  ["", "blank"],
  ["12345", "invalid"],
  ["abcDEF234O", "invalid"],
])("refuse %o : %s", (code, error) => {
  const input = new SecondFactorCodeInput({ code })
  expect(input.isValid).toBe(false)
  expect(input.errors.toRecord()).toEqual({ code: [error] })
})
