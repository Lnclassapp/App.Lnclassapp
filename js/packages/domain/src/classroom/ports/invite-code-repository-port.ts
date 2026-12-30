import type { Result } from "../../shared/result.ts"

export interface InviteCodeRepositoryPort {
  /** Crée le code au besoin (3 essais en cas de collision), puis le réutilise. */
  codeFor(input: { studentId: number }): Promise<Result<string>>
  /** L'identifiant de l'invitant ; un élève anonymisé ou un code inconnu ne désigne personne. */
  inviterFor(input: { code: string }): Promise<number | null>
}
