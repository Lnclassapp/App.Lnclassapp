import type { Result } from "../../shared/result.ts"

export interface StudyRoomReportRepositoryPort {
  /** Verrouille le message, puis enregistre le signalement ; un second du même auteur ne change rien. Message absent ou masqué : not_found. */
  report(input: { postId: number; reporterId: number }): Promise<Result>
}
