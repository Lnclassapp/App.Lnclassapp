import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { ClassroomTeacher, type TaughtClassroom } from "./classroom-teacher.ts"

/** Suivre un exercice assigné (comptes et retardataires nommés) : l'enseignant de la classe qui enseigne la matière du devoir, et l'équipe. */
export class FollowAssignmentPolicy {
  call({
    actor,
    classroom,
    assignmentMaterialId,
    teacherMaterialIds,
  }: {
    actor: Actor | null
    classroom: TaughtClassroom
    assignmentMaterialId: number | null
    teacherMaterialIds: readonly (number | null)[] | null
  }): Result {
    const access = this.classroomAccess({ actor, classroom })
    if (!access.ok || actor?.isTeam) return access
    if (assignmentMaterialId !== null && teacherMaterialIds?.includes(assignmentMaterialId)) return access

    return failure("forbidden")
  }

  /** Garde de la classe, avant la lecture du devoir. Les listes filtrent ensuite les matières de chaque enseignant. */
  classroomAccess({ actor, classroom }: { actor: Actor | null; classroom: TaughtClassroom }): Result {
    if (actor === null) return failure("forbidden")
    if (actor.isTeam || ClassroomTeacher.teaches(actor, classroom)) return success()
    if (ClassroomTeacher.isElsewhere(actor, classroom)) return ClassroomTeacher.OTHER_SCHOOL

    return failure("forbidden")
  }
}
