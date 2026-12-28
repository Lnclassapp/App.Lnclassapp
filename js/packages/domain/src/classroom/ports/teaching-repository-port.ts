export interface TeachingRepositoryPort {
  /** Idempotent. */
  declare(input: { teacherId: number; classroomId: number; at: Date }): Promise<"created" | "already">
  /** Supprime la liaison, sans toucher aux assignations ni aux sessions. */
  withdraw(input: { teacherId: number; classroomId: number }): Promise<void>
  /** schoolId : seulement les classes de cet établissement (l'établissement courant, ADR-0094 §10) ; absent ou null : toutes. */
  classroomIdsFor(input: { teacherId: number; schoolId?: number | null }): Promise<readonly number[]>
  /** Retrait par la direction (ADR-0071) : toutes ses classes de cet établissement, toutes années ; rend le nombre de déclarations supprimées. */
  withdrawAllInSchool(input: { teacherId: number; schoolId: number }): Promise<number>
}
