import type { MembershipRepositoryPort } from "../../classroom/ports/membership-repository-port.ts"
import type { TeachingRepositoryPort } from "../../classroom/ports/teaching-repository-port.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"

type Dependencies = { memberships: MembershipRepositoryPort; teachings: TeachingRepositoryPort }

/**
 * Fait des policies : la classe principale de l'élève est déclarée par l'enseignant dans son établissement courant (ADR-0094
 * §10 : une classe d'un autre de ses établissements n'existe pas, même par son adresse). activeOnly : une classe archivée ne compte pas.
 */
export async function teachesStudent(
  { memberships, teachings }: Dependencies,
  { actor, target, activeOnly }: { actor: Actor | null; target: User; activeOnly: boolean },
): Promise<boolean> {
  if (!actor?.isTeacher || actor.schoolId === null || !target.isStudent) return false

  const membership = await memberships.primaryFor({ studentId: target.id })
  if (!membership || (activeOnly && !membership.isClassroomActive)) return false

  const taught = await teachings.classroomIdsFor({ teacherId: actor.userId, schoolId: actor.schoolId })
  return taught.includes(membership.classroomId)
}
