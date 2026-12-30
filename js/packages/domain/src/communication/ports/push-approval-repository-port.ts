import type { PushApproval } from "../entities/push-approval.ts"

export interface PushApprovalRepositoryPort {
  /** Depuis since (heure de validation), la plus récente d'abord. */
  history(input: { since: Date }): Promise<PushApproval[]>
  /** Supprime les validations faites avant before, avec leurs destinataires. → nombre supprimé. */
  purgeBefore(input: { before: Date }): Promise<number>
}
