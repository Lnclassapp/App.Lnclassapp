import type { HqFact } from "../entities/hq-fact.ts"

export interface HqFactsReadPort {
  /** Exercices donnés et terminés, enregistrés dans ]after, upTo], du plus ancien au plus récent. */
  events(window: { after: Date; upTo: Date }): Promise<HqFact[]>
  /**
   * L'état présent, une clé par objet : classes, jours de séance, enseignants, congés, comptes supprimés. Par tranches, lues à la demande :
   * l'état entier de la production ne tient pas en mémoire.
   */
  state(input: { at: Date }): AsyncIterable<Map<string, HqFact>>
}
