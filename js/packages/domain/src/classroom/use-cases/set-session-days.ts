import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { SessionDaysInput } from "../dtos/session-days-input.ts"
import type { Classroom } from "../entities/classroom.ts"
import { SessionDays } from "../entities/session-days.ts"
import type { SetSessionDaysPolicy } from "../policies/set-session-days-policy.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import type { SessionDaysRepositoryPort } from "../ports/session-days-repository-port.ts"
import { author } from "./support.ts"

export type SavedSessionDays = { readonly classroom: Classroom; readonly sessionDays: SessionDays }

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  sessionDays: SessionDaysRepositoryPort
  policy: SetSessionDaysPolicy
  clock: Clock
}

/** Les jours de séance d'un enseignant dans une classe (ADR-0072 §4.2). */
export class SetSessionDays {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Au moins un jour (audit B-012). Refus : not_found, forbidden (y compris { base: ["classroom_archived"] }), invalid. */
  async call({ actor, dto }: { actor: Actor | null; dto: SessionDaysInput }): Promise<Result<SavedSessionDays>> {
    const { classrooms, sessionDays, policy, clock } = this.#deps
    const classroom = await classrooms.findByPublicId({ publicId: dto.classroomPublicId })
    if (classroom === null) return failure("not_found")
    const allowed = policy.call({ actor, classroom })
    if (!allowed.ok) return allowed
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    // Les échéances déjà données ne changent pas (ADR-0072 §4.3) : seules les assignations suivantes liront ces jours.
    const { weekdays } = dto
    const written = await sessionDays.replace({
      teacherId: author(actor).userId,
      classroomId: classroom.id,
      weekdays,
      at: clock.now(),
    })
    return written ? success({ classroom, sessionDays: new SessionDays({ weekdays }) }) : failure("forbidden")
  }
}
