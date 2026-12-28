import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { KnownDeviceRepositoryPort } from "../ports/known-device-repository-port.ts"

type Dependencies = { devices: KnownDeviceRepositoryPort; digestKey: string | Uint8Array; clock: Clock }

/** Après une connexion, l'appareil retient le compte. */
export class RememberDeviceAccount {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * token : le jeton d'appareil en clair du cookie, null au premier passage. Il est renouvelé à chaque connexion : l'appareil et
   * ses comptes sont conservés, l'ancien jeton ne retrouve plus rien. → le nouveau jeton, que l'API pose dans le cookie
   */
  async call({ token, userId }: { token: string | null; userId: number }): Promise<Result<string>> {
    const { devices, digestKey: key, clock } = this.#deps
    const fresh = SecretDigest.generateToken()
    await devices.remember({
      tokenDigest: SecretDigest.hmac(fresh, { key }),
      previousDigest: token ? SecretDigest.hmac(token, { key }) : null,
      userId,
      at: clock.now(),
    })
    return success(fresh)
  }
}
