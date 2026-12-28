import type { OfflinePackClaims, OfflinePackSignerPort } from "@lnclass/domain/assessment/ports/offline-pack-signer-port"
import { type Clock, systemClock } from "@lnclass/domain/shared/clock"
import { type KeyGenerator, offlinePackSigner } from "@lnclass/rails-compat"

/** Le format, le but, les 30 jours et l'enveloppe d'un an vivent dans rails-compat : Rails relit un jeton de Node, et l'inverse. */
export class OfflinePackSigner implements OfflinePackSignerPort {
  readonly #signer: ReturnType<typeof offlinePackSigner>
  readonly #clock: Clock

  constructor({ keys, clock = systemClock }: { keys: KeyGenerator; clock?: Clock }) {
    this.#signer = offlinePackSigner(keys)
    this.#clock = clock
  }

  async sign(claims: OfflinePackClaims): Promise<string> {
    return this.#signer.sign(claims, this.#clock.now())
  }

  async verify({ token }: { token: unknown }): Promise<OfflinePackClaims | null> {
    const read = this.#signer.read(token, this.#clock.now())
    return read?.status === "valid" ? read.claims : null
  }

  /** Vrai pour un jeton authentique dont les 30 jours sont passés ; faux pour un jeton altéré ou valable. */
  async isExpired({ token }: { token: unknown }): Promise<boolean> {
    return this.#signer.read(token, this.#clock.now())?.status === "expired"
  }
}
