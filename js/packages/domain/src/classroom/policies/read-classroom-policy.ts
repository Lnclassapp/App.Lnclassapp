import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { ClassroomTeacher, type TaughtClassroom } from "./classroom-teacher.ts"

/** studentIds : les adhésions actives. */
export type ReadableClassroom = TaughtClassroom & { readonly studentIds: readonly number[] }

/** showRoster : la liste des élèves, pour les adultes. */
export type ReadClassroomAccess = { readonly showRoster: boolean }

/** Lire une classe : équipe, enseignant de la classe, direction de son école (lecture seule), élève dont c'est la classe active. */
export class ReadClassroomPolicy {
  call({ actor, classroom }: { actor: Actor | null; classroom: ReadableClassroom }): Result<ReadClassroomAccess> {
    if (actor === null) return failure("forbidden")
    if (actor.isTeam || ClassroomTeacher.teaches(actor, classroom) || isOwnSchoolAdmin(actor, classroom)) {
      return success({ showRoster: true })
    }
    if (ClassroomTeacher.isElsewhere(actor, classroom)) return ClassroomTeacher.OTHER_SCHOOL
    if (actor.isStudent && classroom.studentIds.includes(actor.userId)) return success({ showRoster: false })

    return failure("forbidden")
  }
}

/** Audit B-011 : la direction lit, sans rien gérer, les classes de SON école ; jamais celles d'une autre. */
const isOwnSchoolAdmin = (actor: Actor, classroom: ReadableClassroom): boolean =>
  actor.isSchoolAdmin && actor.schoolId !== null && actor.schoolId === classroom.schoolId
