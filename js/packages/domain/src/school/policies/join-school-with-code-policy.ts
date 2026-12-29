import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { TeacherSchools } from "../entities/teacher-schools.ts"

/** Rejoindre un établissement : tout enseignant sous le plafond ; une demande en attente ne le retient pas (ADR-0071 §4.1, 0094 §4.3). */
export class JoinSchoolWithCodePolicy {
  /** schoolsCount : ses rattachements ; 0, l'écran d'attente ; 1 ou 2, un établissement de plus. */
  call(input: { actor: Actor | null; schoolsCount: number }): Result {
    if (!input.actor?.isTeacher) return failure("forbidden")
    if (input.schoolsCount >= TeacherSchools.MAX) return failure("forbidden", { base: ["schools_limit"] })
    return success()
  }
}
