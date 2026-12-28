import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import { CredentialsInput } from "../dtos/credentials-input.ts"
import { SecretDigest } from "../entities/secret-digest.ts"
import type { KnownDeviceRepositoryPort } from "../ports/known-device-repository-port.ts"
import { Authenticate, type Authenticated } from "./authenticate.ts"

type Dependencies = {
  devices: KnownDeviceRepositoryPort
  authenticate: Pick<Authenticate, "call">
  digestKey: string | Uint8Array
  clock: Clock
}

/** Connexion par le seul code sur un appareil reconnu : le numéro vient des comptes de CET appareil, Authenticate fait le reste. */
export class AuthenticateOnKnownDevice {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Un publicId étranger à l'appareil, ou l'absence de jeton, répond comme un code faux, sans rien compter contre un compte. */
  async call({
    token,
    publicId,
    pin,
    ip,
    userAgent,
    client = "web",
  }: {
    token: string | null
    publicId: string | null
    pin: string | null
    ip: string | null
    userAgent: string | null
    client?: string
  }): Promise<Result<Authenticated>> {
    const contact = await this.#contactFor(token, publicId)
    if (contact === null) return failure("invalid", Authenticate.INVALID)

    return this.#deps.authenticate.call({ dto: new CredentialsInput({ contact, pin, ip, userAgent, client }) })
  }

  async #contactFor(token: string | null, publicId: string | null): Promise<string | null> {
    if (!token || !publicId) return null

    const { devices, digestKey, clock } = this.#deps
    return devices.contactFor({ tokenDigest: SecretDigest.hmac(token, { key: digestKey }), publicId, at: clock.now() })
  }
}
