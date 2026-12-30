import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { ClassroomTeacher, type TaughtClassroom } from "./classroom-teacher.ts"

/** Lien d'une classe et retrait d'un élève : l'enseignant de la classe, la direction de son établissement, l'équipe (ADR-0085). */
export class ManageClassroomMembersPolicy {
  /** Hors de son périmètre, la classe n'existe pas pour un enseignant ni pour une direction : not_found, pas forbidden. */
  call({ actor, classroom }: { actor: Actor | null; classroom: TaughtClassroom }): Result {
    if (actor === null || actor.isStudent) return failure("forbidden")
    if (actor.isTeam || ClassroomTeacher.teaches(actor, classroom)) return success()
    if (actor.isSchoolAdmin && actor.schoolId !== null && actor.schoolId === classroom.schoolId) return success()

    return failure("not_found")
  }
}
