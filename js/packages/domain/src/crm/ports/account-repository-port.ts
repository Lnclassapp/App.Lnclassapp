import type { Result } from "../../shared/result.ts"
import type { Account } from "../entities/account.ts"

/** Suivi d'une école, créé à la première écriture. */
export interface AccountRepositoryPort {
  /** Aucune ligne = Prospect sans responsable. */
  findBySchoolId(input: { schoolId: number }): Promise<Account | null>
  /** Crée ou met à jour la ligne de l'école. → invalid { lost_reason: ["blank"] } si « perdue » sans motif */
  save(input: { account: Account }): Promise<Result<Account>>
}
