import type { SessionState } from "../entities/session-state.ts"

/** Sessions serveur, adressées par l'empreinte de leur jeton (ADR-0031, 0050, 0055, 0094). */
export interface SessionRepositoryPort {
  /** → id de la session */
  create(input: { userId: number; tokenDigest: string; ip: string | null; userAgent: string | null; at: Date }): Promise<number>
  findByTokenDigest(input: { tokenDigest: string }): Promise<SessionState | null>
  /** Pose last_seen_at. → true */
  touch(input: { id: number; at: Date }): Promise<boolean>
  markSecondFactorVerified(input: { id: number; at: Date }): Promise<boolean>
  /** Établissement courant d'une session d'enseignant ; null le remet sur son principal. → sessions modifiées (0 : révoquée entre-temps) */
  setCurrentSchool(input: { id: number; schoolId: number | null }): Promise<number>
  destroy(input: { id: number }): Promise<boolean>
  /** → sessions supprimées */
  destroyAllFor(input: { userId: number }): Promise<number>
  /** Toutes celles du compte sauf keepId. → sessions supprimées */
  destroyAllExcept(input: { userId: number; keepId: number }): Promise<number>
}
