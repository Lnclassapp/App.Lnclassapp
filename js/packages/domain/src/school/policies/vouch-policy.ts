import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { JoinRequest } from "../entities/join-request.ts"
import type { School } from "../entities/school.ts"

/** Parrainer une demande : un enseignant du même établissement actif, jamais le demandeur (ADR-0063). */
export class VouchPolicy {
  /** school : l'établissement de la demande. */
  call(input: {
    actor: Actor | null
    request: Pick<JoinRequest, "schoolId" | "teacherId">
    school: Pick<School, "isActive"> | null
  }): Result {
    const { actor, request, school } = input
    if (!actor?.isTeacher || !school?.isActive) return failure("forbidden")
    return actor.schoolId === request.schoolId && actor.userId !== request.teacherId ? success() : failure("forbidden")
  }
}
