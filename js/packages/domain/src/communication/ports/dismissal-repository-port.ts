/** Un rejet est unique par annonce et par compte. */
export interface DismissalRepositoryPort {
  /** Idempotent : un second rejet garde la date du premier. */
  dismiss(input: { messageId: number; userId: number; at: Date }): Promise<true>
  /** → false s'il n'y avait pas de rejet. */
  restore(input: { messageId: number; userId: number }): Promise<boolean>
}
