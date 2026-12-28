import { Classroom, type ClassroomFields } from "../../../src/classroom/entities/classroom.ts"
import { Actor, type ActorFields } from "../../../src/identity/entities/actor.ts"
import type { Result } from "../../../src/shared/result.ts"

/** Établissement de la classe et de l'acteur, sauf mention contraire. */
export const SCHOOL_ID = 7

export const actor = (role: string, changes: Partial<ActorFields> = {}): Actor =>
  new Actor({ userId: 1, role, schoolId: SCHOOL_ID, ...changes })

/** Une classe active, tenue par l'enseignant 1. */
export const classroom = (changes: ClassroomFields = {}): Classroom => new Classroom({ teacherIds: [1], schoolId: SCHOOL_ID, ...changes })

/** « ok », « forbidden », ou « forbidden: other_school » quand le refus dit sa raison. */
export const outcome = (result: Result<unknown>): string => {
  if (result.ok) return "ok"
  const reasons = Object.entries(result.errors).flatMap(([field, codes]) => (field === "base" ? codes : [`${field} ${codes}`]))
  return [result.code, ...reasons].join(": ")
}
