import { db } from "@lnclass/db"
import { TeacherProfile } from "@lnclass/domain/identity/entities/teacher-profile"
import type { TeacherProfileRepositoryPort } from "@lnclass/domain/identity/ports/teacher-profile-repository-port"

export class TeacherProfileRepository implements TeacherProfileRepositoryPort {
  async findByUserId({ userId }: { userId: number }): Promise<TeacherProfile | null> {
    const row = await db()
      .selectFrom("teacher_profiles")
      .select(["user_id", "onboarding_completed_at"])
      .where("user_id", "=", userId)
      .executeTakeFirst()
    return row ? new TeacherProfile({ userId: row.user_id, onboardingCompletedAt: row.onboarding_completed_at }) : null
  }

  /** Idempotent : une date déjà posée n'est jamais déplacée. */
  async completeOnboarding({ userId, at }: { userId: number; at: Date }): Promise<boolean> {
    await db()
      .updateTable("teacher_profiles")
      .set({ onboarding_completed_at: at, updated_at: at })
      .where("user_id", "=", userId)
      .where("onboarding_completed_at", "is", null)
      .execute()
    return true
  }
}
