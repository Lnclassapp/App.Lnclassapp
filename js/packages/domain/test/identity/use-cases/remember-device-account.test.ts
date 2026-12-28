import { expect, test } from "vitest"
import { RememberDeviceAccount } from "../../../src/identity/use-cases/remember-device-account.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { digest, fakeDevices, granted } from "../fakes.ts"

const NOW = new Date("2026-12-02T09:00:00Z")

async function remember(token: string | null) {
  const devices = fakeDevices()
  const useCase = new RememberDeviceAccount({ devices, digestKey: "key", clock: fixedClock(NOW) })
  return { token: granted(await useCase.call({ token, userId: 7 })), devices }
}

test("sans jeton, en tire un neuf et ne garde que son haché", async () => {
  const { token, devices } = await remember(null)
  expect(token.length).toBeGreaterThanOrEqual(43)
  expect(devices.received("remember")).toEqual([{ tokenDigest: digest(token), userId: 7, at: NOW, previousDigest: null }])
  expect(JSON.stringify(devices.received("remember"))).not.toContain(token)
})

test("avec un jeton, en tire un nouveau et donne l'ancien haché, pour renouveler le même appareil", async () => {
  const { token, devices } = await remember("old-token")
  expect(token).not.toBe("old-token")
  expect(devices.received("remember")).toMatchObject([{ tokenDigest: digest(token), previousDigest: digest("old-token") }])
})

test("un jeton vide est remplacé", async () => {
  const { token, devices } = await remember("")
  expect(token).not.toBe("")
  expect(devices.received("remember")).toMatchObject([{ previousDigest: null }])
})
