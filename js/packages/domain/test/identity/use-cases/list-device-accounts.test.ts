import { expect, test } from "vitest"
import { KnownDevice } from "../../../src/identity/entities/known-device.ts"
import { ListDeviceAccounts } from "../../../src/identity/use-cases/list-device-accounts.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { digest, fakeDevices, granted } from "../fakes.ts"

const NOW = new Date("2026-12-02T09:00:00Z")

async function list(token: string | null, device: KnownDevice | null = null) {
  const devices = fakeDevices({ findByTokenDigest: async () => device })
  const result = await new ListDeviceAccounts({ devices, digestKey: "key", clock: fixedClock(NOW) }).call({ token })
  return { device: granted(result), devices }
}

test("lit l'appareil par le haché du jeton, jamais par le jeton", async () => {
  const known = new KnownDevice({ id: 1, accounts: [] })
  const { device, devices } = await list("tok", known)
  expect(device).toBe(known)
  expect(devices.received("findByTokenDigest")).toEqual([{ tokenDigest: digest("tok"), at: NOW }])
})

test("sans jeton, aucun appareil, et le dépôt n'est pas interrogé", async () => {
  const { device, devices } = await list(null, new KnownDevice({ id: 1, accounts: [] }))
  expect(device).toBeNull()
  expect(devices.called).toEqual([])
})

test("un jeton inconnu n'a pas d'appareil", async () => {
  expect((await list("tok")).device).toBeNull()
})
