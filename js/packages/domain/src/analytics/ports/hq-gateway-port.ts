import type { HqBatch } from "../entities/hq-fact.ts"

/** HQ ne répond pas (réseau, panne) : on réessaie au passage suivant. */
export class HqUnreachable extends Error {}
/** HQ a lu l'envoi et le refuse : un fait au moins ne respecte pas le contrat. */
export class HqRefused extends Error {}

export interface HqGatewayPort {
  /** Rend l'heure jusqu'à laquelle HQ a tout reçu. */
  /** Lève HqUnreachable, HqRefused, ou une autre erreur pour un réglage faux (secret, adresse). */
  send(batch: HqBatch): Promise<Date>
}
