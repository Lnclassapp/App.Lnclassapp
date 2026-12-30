import { expect, test } from "vitest"
import { KnownDevice } from "../../../src/identity/entities/known-device.ts"
import { KnownDeviceAccount } from "../../../src/identity/entities/known-device-account.ts"

const account = (publicId: string, firstName: string | null = "Awa") =>
  new KnownDeviceAccount({
    publicId,
    userId: 1,
    firstName,
    maskedContact: "05 84 2• •• 85",
    lastUsedAt: new Date("2026-09-25T12:00:00Z"),
  })

test("le premier compte est montré, les autres sont derrière « changer de compte »", () => {
  const device = new KnownDevice({ id: 1, accounts: [account("a".repeat(14)), account("b".repeat(14), "Koffi")] })
  expect(device.primary?.firstName).toBe("Awa")
  expect(device.others.map((other) => other.firstName)).toEqual(["Koffi"])
  expect(device.isEmpty).toBe(false)
})

test("un appareil sans compte est vide", () => {
  expect(new KnownDevice({ id: 1, accounts: [] })).toMatchObject({ isEmpty: true, primary: null })
})

test("un compte montre l'initiale de son prénom", () => {
  expect(["élodie", "  awa", "", null].map((name) => account("a".repeat(14), name).initial)).toEqual(["É", "A", "", ""])
})

test("3 comptes et 90 jours au plus", () => {
  expect(KnownDevice.MAX_ACCOUNTS).toBe(3)
  expect(KnownDevice.RETENTION).toBe(7_776_000_000)
})
