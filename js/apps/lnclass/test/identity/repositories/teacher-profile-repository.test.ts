import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { TeacherProfileRepository } from "#server/infrastructure/identity/repositories/teacher-profile-repository.ts"
import { AT, after, DAY, student, teacher, withDatabase } from "./support.ts"

const repository = new TeacherProfileRepository()

withDatabase()

it(
  "findByUserId rend le profil, ou null sans profil",
  inRollback(async () => {
    const user = await teacher({ onboarded: false })
    expect(await repository.findByUserId({ userId: user.id })).toMatchObject({ userId: user.id, isOnboarded: false })
    expect(await repository.findByUserId({ userId: (await student()).id })).toBeNull()
  }),
)

it(
  "completeOnboarding est idempotent, et ne termine que son compte",
  inRollback(async () => {
    const userId = (await teacher({ onboarded: false })).id
    const colleague = (await teacher({ onboarded: false })).id
    expect(await repository.completeOnboarding({ userId, at: after(-2 * DAY) })).toBe(true)
    expect(await repository.completeOnboarding({ userId, at: AT })).toBe(true)
    expect((await repository.findByUserId({ userId }))?.onboardingCompletedAt).toEqual(after(-2 * DAY))
    expect((await repository.findByUserId({ userId: colleague }))?.onboardingCompletedAt).toBeNull()
  }),
)
