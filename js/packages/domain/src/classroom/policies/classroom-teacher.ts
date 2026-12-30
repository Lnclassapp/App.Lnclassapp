import type { Actor } from "../../identity/entities/actor.ts"
import { type Failure, failure } from "../../shared/result.ts"

export type TaughtClassroom = { readonly teacherIds: readonly number[]; readonly schoolId: number | null }

/** Le refus d'une classe d'un autre de ses établissements : l'écran dit quoi faire (UDR-0098 §3.5). */
const OTHER_SCHOOL: Failure = failure("forbidden", { base: ["other_school"] })

/** Fait commun des policies d'une classe : l'acteur y enseigne, et elle est dans son établissement courant (ADR-0094). */
export const ClassroomTeacher = {
  OTHER_SCHOOL,

  /** Une classe d'un autre de ses établissements n'existe pas tant qu'il n'y est pas passé (ADR-0094 §4.3). */
  teaches: (actor: Actor, classroom: TaughtClassroom): boolean =>
    ClassroomTeacher.isLinked(actor, classroom) && classroom.schoolId === actor.schoolId,

  /** Il y enseigne, mais dans un autre de ses établissements. */
  isElsewhere: (actor: Actor, classroom: TaughtClassroom): boolean =>
    ClassroomTeacher.isLinked(actor, classroom) && classroom.schoolId !== actor.schoolId,

  isLinked: (actor: Actor, classroom: Pick<TaughtClassroom, "teacherIds">): boolean =>
    actor.isTeacher && classroom.teacherIds.includes(actor.userId),
}
