import type { TeacherProfile } from "../entities/teacher-profile.ts"

/** Profil enseignant et son onboarding (ADR-0027, 0030). */
export interface TeacherProfileRepositoryPort {
  findByUserId(input: { userId: number }): Promise<TeacherProfile | null>
  /** Idempotent. → true */
  completeOnboarding(input: { userId: number; at: Date }): Promise<boolean>
}
