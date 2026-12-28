import type { TeachingRepositoryPort } from "../../classroom/ports/teaching-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { CompleteOnboardingPolicy } from "../policies/complete-onboarding-policy.ts"
import type { TeacherProfileRepositoryPort } from "../ports/teacher-profile-repository-port.ts"
import { present } from "./present.ts"

type Dependencies = {
  profiles: TeacherProfileRepositoryPort
  teachings: TeachingRepositoryPort
  policy: CompleteOnboardingPolicy
  clock: Clock
}

/** L'enseignant termine sa configuration ; l'état est enregistré, jamais déduit (ADR-0030). Idempotent. */
export class CompleteTeacherOnboarding {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** → forbidden | invalid (aucune classe déclarée) */
  async call({ actor }: { actor: Actor | null }): Promise<Result> {
    const { profiles, teachings, policy, clock } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed

    const { userId } = present(actor)
    const classroomIds = await teachings.classroomIdsFor({ teacherId: userId })
    if (classroomIds.length === 0) return failure("invalid", { base: ["no_classroom"] })

    await profiles.completeOnboarding({ userId, at: clock.now() })
    return success()
  }
}
