export interface OfflinePackDeliveryRepositoryPort {
  /** Enregistre une remise : crée la ligne, ou avance last_delivered_at. first_delivered_at n'est jamais reculé ni avancé. */
  record(input: { studentId: number; exerciseId: number; at: Date }): Promise<void>
  /** La première remise du corrigé de cet exercice à cet élève. */
  firstDeliveredAt(input: { studentId: number; exerciseId: number }): Promise<Date | null>
}
