import { expect, test } from "vitest"
import { ForgetDeviceAccount } from "../../../src/identity/use-cases/forget-device-account.ts"
import { digest, fakeDevices, granted } from "../fakes.ts"

const setup = () => {
  const devices = fakeDevices({ forget: async () => 2 })
  return { devices, forget: new ForgetDeviceAccount({ devices, digestKey: "key" }) }
}

test("oublie un compte de l'appareil par le haché de son jeton et dit combien il en reste", async () => {
  const { devices, forget } = setup()
  expect(granted(await forget.call({ token: "tok", publicId: "abc" }))).toBe(2)
  expect(devices.received("forget")).toEqual([{ tokenDigest: digest("tok"), publicId: "abc" }])
})

test("sans jeton, rien n'est oublié et rien ne reste", async () => {
  const { devices, forget } = setup()
  expect(granted(await forget.call({ token: null, publicId: "abc" }))).toBe(0)
  expect(devices.called).toEqual([])
})
