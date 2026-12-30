import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { ClassroomTeacher, type TaughtClassroom } from "./classroom-teacher.ts"

/** L'enseignant de la classe renseigne ses propres jours de séance, sur une classe active ; l'équipe n'en a pas (ADR-0072). */
export class SetSessionDaysPolicy {
  /** Les jours écrits sont toujours ceux de l'acteur. */
  call({ actor, classroom }: { actor: Actor | null; classroom: TaughtClassroom & { readonly isActive: boolean } }): Result {
    if (actor !== null && ClassroomTeacher.isElsewhere(actor, classroom)) return ClassroomTeacher.OTHER_SCHOOL
    if (actor === null || !ClassroomTeacher.teaches(actor, classroom)) return failure("forbidden")
    if (!classroom.isActive) return failure("forbidden", { base: ["classroom_archived"] })

    return success()
  }
}
