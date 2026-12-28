import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { ClassroomTeacher, type TaughtClassroom } from "./classroom-teacher.ts"

/** L'enseignant de la classe et l'équipe agissent sur une classe (ADR-0028, 0030, 0094). */
export class TeachPolicy {
  call({ actor, classroom }: { actor: Actor | null; classroom: TaughtClassroom }): Result {
    if (actor === null) return failure("forbidden")
    if (actor.isTeam || ClassroomTeacher.teaches(actor, classroom)) return success()
    if (ClassroomTeacher.isElsewhere(actor, classroom)) return ClassroomTeacher.OTHER_SCHOOL

    return failure("forbidden")
  }
}
