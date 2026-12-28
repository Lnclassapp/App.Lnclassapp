import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { DeclareTeachingPolicy } from "../policies/declare-teaching-policy.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import type { TeachingRepositoryPort } from "../ports/teaching-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  teachings: TeachingRepositoryPort
  policy: DeclareTeachingPolicy
  clock: Clock
}

/** Un enseignant se déclare dans une classe active de son établissement (CL-09). */
export class DeclareTeaching {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Déclarer deux fois réussit sans doublon. Refus : not_found, forbidden (autre école, classe archivée). */
  async call({ actor, classroomPublicId }: { actor: Actor | null; classroomPublicId: string }): Promise<Result<Classroom>> {
    const { classrooms, teachings, policy, clock } = this.#deps
    const classroom = await classrooms.findByPublicId({ publicId: classroomPublicId })
    if (classroom === null) return failure("not_found")
    const allowed = policy.call({ actor, classroom })
    if (!allowed.ok) return allowed

    await teachings.declare({ teacherId: author(actor).userId, classroomId: classroom.id, at: clock.now() })
    return success(classroom)
  }
}
