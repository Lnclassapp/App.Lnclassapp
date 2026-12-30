import { expect, test } from "vitest"
import { PurgeKnownDevices } from "../../../src/identity/use-cases/purge-known-devices.ts"
import { fakeDevices, granted } from "../fakes.ts"

test("purge ce que le dépôt garde au-delà de la durée de conservation, à la date donnée", async () => {
  const [devices, at] = [fakeDevices(), new Date("2026-12-02T03:00:00Z")]
  expect(granted(await new PurgeKnownDevices({ devices }).call({ at }))).toBe(2)
  expect(devices.received("purgeExpired")).toEqual([{ at }])
})
