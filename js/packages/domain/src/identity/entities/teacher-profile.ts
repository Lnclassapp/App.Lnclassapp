export class TeacherProfile {
  readonly userId: number
  readonly onboardingCompletedAt: Date | null

  constructor({ userId, onboardingCompletedAt }: { userId: number; onboardingCompletedAt: Date | null }) {
    this.userId = userId
    this.onboardingCompletedAt = onboardingCompletedAt
  }

  get isOnboarded(): boolean {
    return this.onboardingCompletedAt !== null
  }
}
