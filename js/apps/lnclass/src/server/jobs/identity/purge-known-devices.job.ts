import { PurgeKnownDevices } from "@lnclass/domain/identity/use-cases/purge-known-devices"
import { systemClock } from "@lnclass/domain/shared/clock"
import { log } from "#server/http/log.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import { defineJob } from "#server/jobs/runner.ts"

/** Chaque jour : comptes retenus inutilisés depuis 90 jours, puis appareils laissés vides. L'échec est tracé et relevé par la file. */
export default defineJob({
  name: "identity/purge_known_devices",
  cron: "30 5 * * *",
  async perform() {
    const result = await new PurgeKnownDevices({ devices: new KnownDeviceRepository() }).call({ at: systemClock.now() })
    if (!result.ok) throw new Error(`PurgeKnownDevices : ${result.code}`)
    log.info("known_device_accounts_purged", { count: result.value })
    return result.value
  },
})
