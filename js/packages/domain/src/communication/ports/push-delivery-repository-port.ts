import type { CalendarDate } from "../../shared/calendar-date.ts"

export type PushDeliveryStatus = "delivered" | "retry" | "failed" | "not_configured" | "gone" | "disabled"

export interface PushDeliveryRepositoryPort {
  /**
   * Un envoi est unique par élève, motif et clé d'objet : l'écriture est un upsert. Un statut provisoire (disabled,
   * not_configured, retry) est remplacé ; un statut définitif (delivered, gone, failed) ne bouge plus.
   * → true si enregistré, false si déjà connu (statut définitif).
   */
  record(input: { userId: number; motive: string; objectKey: string; status: PushDeliveryStatus; at: Date }): Promise<boolean>
  /** true pour un statut définitif seulement : un motif noté disabled ou not_configured n'est pas « brûlé ». */
  isSent(input: { userId: number; motive: string; objectKey: string }): Promise<boolean>
  /** Le dernier envoi réellement parti (delivered), de ce motif s'il est donné. */
  lastSentAt(input: { userId: number; motive?: string | null }): Promise<Date | null>
  /**
   * Les notifications reçues ce jour d'Abidjan (= jour UTC), de ce motif s'il est donné. Des exercices partis ensemble (même
   * instant) sont une seule notification.
   */
  sentCount(input: { userId: number; onDate: CalendarDate; motive?: string | null }): Promise<number>
  /** L'envoi delivered de cet élève pour cette clé d'objet : le journal écrit push_sent et push_opened sous sa clé. */
  findDelivered(input: { userId: number; objectKey: string }): Promise<{ readonly id: number; readonly motive: string } | null>
  /** → nombre supprimé. */
  purgeBefore(input: { before: Date }): Promise<number>
}
