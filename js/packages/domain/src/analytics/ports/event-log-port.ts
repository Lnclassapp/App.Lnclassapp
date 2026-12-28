import type { Event } from "../entities/event.ts"

/** Journal d'événements d'usage : ajout seul, doublon (name, dedup_key) ignoré, jamais bloquant pour le geste. */
export interface EventLogPort {
  /** true si écrit ou déjà présent ; false si l'écriture a échoué (signalée par l'adaptateur, le geste continue). */
  record(input: { event: Event }): Promise<boolean>
  /** Reprise d'historique : un seul INSERT … ON CONFLICT DO NOTHING ; une erreur SQL remonte. Rend les lignes réellement écrites, doublons exclus. */
  recordMany(input: { events: readonly Event[] }): Promise<number>
}
