import type { Result } from "../../shared/result.ts"
import type { SignupSource } from "../entities/signup-source.ts"

export interface SignupAttributionRepositoryPort {
  /** Un succès même si une ligne existait déjà : elle reste inchangée. */
  record(input: { studentId: number; classroomId: number; source: SignupSource; inviterId: number | null; at: Date }): Promise<Result>
}
