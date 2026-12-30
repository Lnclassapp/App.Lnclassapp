import type { HqFact } from "../entities/hq-fact.ts"

export interface HqFactsReadPort {
  /** Exercices donnés et terminés, enregistrés dans ]after, upTo], du plus ancien au plus récent. */
  events(window: { after: Date; upTo: Date }): Promise<HqFact[]>
  /** L'état présent, une clé par objet : classes, jours de séance, congés, comptes supprimés. */
  state(input: { at: Date }): Promise<Map<string, HqFact>>
}
