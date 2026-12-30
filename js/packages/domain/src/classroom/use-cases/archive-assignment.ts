import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Assignment } from "../entities/assignment.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { AssignPolicy } from "../policies/assign-policy.ts"
import type { AssignmentRepositoryPort } from "../ports/assignment-repository-port.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import { author } from "./support.ts"

export type ArchivedAssignment = { readonly assignment: Assignment; readonly classroom: Classroom }

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  assignments: AssignmentRepositoryPort
  policy: AssignPolicy
  clock: Clock
}

type Input = { actor: Actor | null; classroomPublicId: string; publicId: string }

/** Retire une assignation : la ligne est archivée, jamais supprimée (ADR-0048). */
export class ArchiveAssignment {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * La classe est annoncée par l'écran : l'assignation doit lui appartenir. Refus : not_found, forbidden,
   * conflict { base: ["already_archived"] }.
   */
  async call({ actor, classroomPublicId, publicId }: Input): Promise<Result<ArchivedAssignment>> {
    const { classrooms, assignments, policy, clock } = this.#deps
    const classroom = await classrooms.findByPublicId({ publicId: classroomPublicId })
    if (classroom === null) return failure("not_found")
    const allowed = policy.call({ actor, classroom })
    if (!allowed.ok) return allowed

    const assignment = await assignments.findByPublicId({ publicId })
    if (assignment === null || assignment.classroomId !== classroom.id) return failure("not_found")
    if (!assignment.isActive) return failure("conflict", { base: ["already_archived"] })

    const at = clock.now()
    await assignments.archive({ id: assignment.id, archivedById: author(actor).userId, at })
    return success({ assignment: new Assignment({ ...assignment, status: "archived", archivedAt: at }), classroom })
  }
}
