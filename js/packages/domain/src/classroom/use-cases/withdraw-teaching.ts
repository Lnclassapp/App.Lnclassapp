import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { WithdrawTeachingPolicy } from "../policies/withdraw-teaching-policy.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import type { TeachingRepositoryPort } from "../ports/teaching-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  teachings: TeachingRepositoryPort
  policy: WithdrawTeachingPolicy
}

/** Se retirer d'une classe supprime la déclaration, et rien d'autre (CL-09). */
export class WithdrawTeaching {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : not_found, forbidden (autre école). Une classe archivée se quitte (audit B-013). */
  async call({ actor, classroomPublicId }: { actor: Actor | null; classroomPublicId: string }): Promise<Result<Classroom>> {
    const { classrooms, teachings, policy } = this.#deps
    const classroom = await classrooms.findByPublicId({ publicId: classroomPublicId })
    if (classroom === null) return failure("not_found")
    const allowed = policy.call({ actor, classroom })
    if (!allowed.ok) return allowed

    await teachings.withdraw({ teacherId: author(actor).userId, classroomId: classroom.id })
    return success(classroom)
  }
}
