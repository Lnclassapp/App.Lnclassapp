import { FollowAssignmentPolicy } from "@lnclass/domain/classroom/policies/follow-assignment-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { Failure } from "@lnclass/domain/shared/result"
import { failure } from "@lnclass/domain/shared/result"
import {
  AssignmentFollowUpQuery,
  type AssignmentFollowUpQueryRow,
} from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { ClassroomHeaderQuery, type ClassroomHeaderQueryRow } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"
import { ClassroomOverviewQuery } from "#server/infrastructure/classroom/queries/classroom-overview-query.ts"

export type ReadableFollowUp = { ok: true; classroom: ClassroomHeaderQueryRow; followUp: AssignmentFollowUpQueryRow }

/**
 * La garde du suivi d'un devoir et de sa relance : la classe, puis la matière du devoir, puis seulement la lecture qui nomme des élèves.
 * Une classe archivée n'a plus de page, quel que soit le rôle (ADR-0088) ; un devoir archivé ou d'une autre classe : not_found.
 */
export async function readFollowUp(input: {
  actor: Actor | null
  classroomPublicId: string
  publicId: string
}): Promise<ReadableFollowUp | Failure> {
  const { actor, classroomPublicId, publicId } = input
  const classroom = await new ClassroomHeaderQuery().call({ publicId: classroomPublicId })
  if (classroom === null || classroom.status === "archived") return failure("not_found")
  const policy = new FollowAssignmentPolicy()
  const allowed = policy.classroomAccess({ actor, classroom })
  if (!allowed.ok) return allowed

  const query = new AssignmentFollowUpQuery()
  const keys = { classroomPublicId: classroom.publicId, publicId }
  let materialId: number | null = null
  if (actor?.isTeacher) {
    const fields = await query.accessFields(keys)
    if (fields === null) return failure("not_found")
    materialId = fields.materialId
    const teacherMaterialIds = await ClassroomOverviewQuery.teacherMaterialIds(actor.userId, classroom.schoolId)
    if (!policy.call({ actor, classroom, assignmentMaterialId: materialId, teacherMaterialIds }).ok) return failure("forbidden")
  }
  const followUp = await query.call({ ...keys, materialId })
  return followUp === null ? failure("not_found") : { ok: true, classroom, followUp }
}
