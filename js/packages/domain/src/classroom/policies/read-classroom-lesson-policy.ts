import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { type ReadableClassroom, ReadClassroomPolicy } from "./read-classroom-policy.ts"

/** canAssign : l'écran n'affiche la barre d'assignation que s'il est vrai ; il ne relit jamais le rôle. */
export type ReadClassroomLessonAccess = { readonly canAssign: boolean }

/** Lire la leçon et une feuille depuis une classe : équipe et enseignant (et assignent), direction de son établissement (lecture seule). */
export class ReadClassroomLessonPolicy {
  /** Une direction hors de l'établissement de la classe ne doit pas la savoir existante : not_found, pas forbidden. */
  call({ actor, classroom }: { actor: Actor | null; classroom: ReadableClassroom }): Result<ReadClassroomLessonAccess> {
    if (actor?.isSchoolAdmin) {
      const isOwnSchool = actor.schoolId !== null && actor.schoolId === classroom.schoolId
      return isOwnSchool ? success({ canAssign: false }) : failure("not_found")
    }

    const read = new ReadClassroomPolicy().call({ actor, classroom })
    if (!read.ok) return read

    // L'élève lit la classe sans son détail : ces deux pages ne lui sont pas ouvertes.
    return read.value.showRoster ? success({ canAssign: true }) : failure("forbidden")
  }
}
