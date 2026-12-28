import type { PushCandidate } from "../entities/push-candidate.ts"

export interface PushCandidatesPort {
  /** userIds : limite aux élèves donnés (relecture juste avant l'envoi) ; null ou absent : tous. */
  for(input: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]>
}
