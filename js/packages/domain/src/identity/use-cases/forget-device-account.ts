import { type Result, success } from "../../shared/result.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { KnownDeviceRepositoryPort } from "../ports/known-device-repository-port.ts"

/** Retire un compte de cet appareil. Pas de policy : seul le jeton de l'appareil agit, sur ses propres comptes. */
export class ForgetDeviceAccount {
  readonly #deps: { devices: KnownDeviceRepositoryPort; digestKey: string | Uint8Array }

  constructor(deps: { devices: KnownDeviceRepositoryPort; digestKey: string | Uint8Array }) {
    this.#deps = deps
  }

  /** → comptes restants sur l'appareil ; 0 sans jeton */
  async call({ token, publicId }: { token: string | null; publicId: string }): Promise<Result<number>> {
    if (!token) return success(0)

    const tokenDigest = SecretDigest.hmac(token, { key: this.#deps.digestKey })
    return success(await this.#deps.devices.forget({ tokenDigest, publicId }))
  }
}
