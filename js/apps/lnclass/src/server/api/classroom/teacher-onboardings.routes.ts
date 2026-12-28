import { CompleteOnboardingPolicy } from "@lnclass/domain/identity/policies/complete-onboarding-policy"
import { CompleteTeacherOnboarding } from "@lnclass/domain/identity/use-cases/complete-teacher-onboarding"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { redirectTo, sendErrors, sendResult } from "#server/http/responses.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { TeacherProfileRepository } from "#server/infrastructure/identity/repositories/teacher-profile-repository.ts"

const TEXTS = "classroom.teacher_onboardings.create"

export default (router: Router): void => {
  router.post("/api/teachers/onboarding", roles("teacher"), async (c) => {
    const complete = new CompleteTeacherOnboarding({
      profiles: new TeacherProfileRepository(),
      teachings: new TeachingRepository(),
      policy: new CompleteOnboardingPolicy(),
      clock: systemClock,
    })
    const result = await complete.call({ actor: c.var.actor })
    if (!result.ok && result.code === "invalid") return sendErrors(c, { base: [t(`${TEXTS}.no_classroom`)] })
    return sendResult(c, result, () => redirectTo(c, HOME_PATHS.teacher_home, { notice: t(`${TEXTS}.completed`) }))
  })
}
