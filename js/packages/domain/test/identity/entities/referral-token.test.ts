import { expect, test } from "vitest"
import { ReferralToken } from "../../../src/identity/entities/referral-token.ts"
import { ShareChannel } from "../../../src/identity/entities/share-channel.ts"

// CP-01, CP-03 (ADR-0063) : le jeton voyage dans une adresse ; seule sa forme est jugée ici.
test("un jeton de 12 caractères hexadécimaux est gardé, sans espaces et en minuscules", () => {
  expect(ReferralToken.normalize(" 0A1B2C3D4E5F ")).toBe("0a1b2c3d4e5f")
})

test.each([null, "", "0a1b2c", "0a1b2c3d4e5f6", "0a1b2c3d4e5g", "usr-41"])("tout autre jeton est oublié : %o", (raw) => {
  expect(ReferralToken.normalize(raw)).toBeNull()
})

test("CP-04 : whatsapp, sms, copy et native sont les seuls canaux", () => {
  expect(ShareChannel.ALL).toEqual(["whatsapp", "sms", "copy", "native"])
  expect(ShareChannel.isValid("sms")).toBe(true)
  expect(ShareChannel.isValid("email")).toBe(false)
})
