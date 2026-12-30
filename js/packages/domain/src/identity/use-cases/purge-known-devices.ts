import { type Result, success } from "../../shared/result.ts"
import type { KnownDeviceRepositoryPort } from "../ports/known-device-repository-port.ts"

/** Tâche planifiée : oublie les comptes d'appareil inutilisés depuis KnownDevice.RETENTION. */
export class PurgeKnownDevices {
  readonly #devices: KnownDeviceRepositoryPort

  constructor({ devices }: { devices: KnownDeviceRepositoryPort }) {
    this.#devices = devices
  }

  /** → comptes supprimés */
  async call({ at }: { at: Date }): Promise<Result<number>> {
    return success(await this.#devices.purgeExpired({ at }))
  }
}
