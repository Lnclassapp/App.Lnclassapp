import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { KnownDevice } from "../entities/known-device.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { KnownDeviceRepositoryPort } from "../ports/known-device-repository-port.ts"

type Dependencies = { devices: KnownDeviceRepositoryPort; digestKey: string | Uint8Array; clock: Clock }

/** Les comptes retenus par cet appareil, retrouvé par son jeton. */
export class ListDeviceAccounts {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → null sans jeton, jeton inconnu ou sans compte valide */
  async call({ token }: { token: string | null }): Promise<Result<KnownDevice | null>> {
    if (!token) return success(null)

    const { devices, digestKey, clock } = this.#deps
    return success(await devices.findByTokenDigest({ tokenDigest: SecretDigest.hmac(token, { key: digestKey }), at: clock.now() }))
  }
}
