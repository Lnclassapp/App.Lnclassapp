import type { Actor } from "../../identity/entities/actor.ts"
import type { SessionRepositoryPort } from "../../identity/ports/session-repository-port.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { School } from "../entities/school.ts"
import type { SwitchCurrentSchoolPolicy } from "../policies/switch-current-school-policy.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"

type Dependencies = { schools: SchoolRepositoryPort; sessions: SessionRepositoryPort; policy: SwitchCurrentSchoolPolicy }

/** La session d'un enseignant passe sur un autre de ses établissements (ADR-0094 §4.4). */
export class SwitchCurrentSchool {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * sessionId : la session courante, jamais un paramètre. Refus : forbidden ; not_found (établissement inconnu, ou session
   * révoquée entre-temps : rien n'est écrit, rien n'est annoncé).
   */
  async call(input: { actor: Actor | null; sessionId: number; schoolPublicId: string | null }): Promise<Result<School>> {
    const { schools, sessions, policy } = this.#deps
    const { actor, sessionId, schoolPublicId } = input
    if (!actor?.isTeacher) return failure("forbidden")

    const school = schoolPublicId === null ? null : await schools.findByPublicId({ publicId: schoolPublicId })
    if (school === null) return failure("not_found")

    const attached = (await schools.schoolIdsFor({ teacherId: actor.userId })).includes(school.id)
    const allowed = policy.call({ actor, attached })
    if (!allowed.ok) return allowed
    if ((await sessions.setCurrentSchool({ id: sessionId, schoolId: school.id })) === 0) return failure("not_found")

    return success(school)
  }
}
