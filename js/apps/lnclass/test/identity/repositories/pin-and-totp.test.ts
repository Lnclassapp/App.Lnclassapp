import { describe, expect, it } from "vitest"
import { digestPin } from "#server/infrastructure/identity/repositories/pin-digest.ts"
import { totpCode } from "#server/infrastructure/identity/repositories/totp.ts"

describe("secret TOTP", () => {
  it("le code de la RFC 6238, avec ou sans remplissage, en minuscules aussi", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    expect(totpCode(secret, 1)).toBe("287082")
    expect(totpCode(`${secret.toLowerCase()}====`, 1)).toBe("287082")
  })

  it.each(["GEZDGNB1", "GEZD GNB", "GEZDGNB8"])("%s : un caractère hors Base32 est refusé", (secret) => {
    expect(() => totpCode(secret, 1)).toThrow(new RangeError("secret TOTP : caractère hors Base32"))
  })
})

it("un PIN vide n'a pas d'empreinte", () => {
  expect(() => digestPin("")).toThrow(new RangeError("PIN vide"))
})
