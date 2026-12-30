import type { Result } from "../../shared/result.ts"
import type { Membership } from "../entities/membership.ts"
import type { StudentArrivalChannel } from "../entities/student-arrival-channel.ts"

export interface MembershipRepositoryPort {
  /** Adhésion principale active (left_at nul), avec le statut de sa classe. */
  primaryFor(input: { studentId: number }): Promise<Membership | null>
  /**
   * Rouvre l'adhésion close d'un élève à cette classe (retrait levé, joined_at = at) au lieu d'en créer une seconde.
   * Index unique partiel : conflict { base: ["already_member"] }.
   */
  addPrimary(input: { classroomId: number; studentId: number; via: StudentArrivalChannel; at: Date }): Promise<Result>
  /** Pose left_at sur l'adhésion principale active ; false s'il n'y en avait aucune. */
  leavePrimary(input: { studentId: number; at: Date }): Promise<boolean>
  /** ADR-0085 §4.5 : clôt l'adhésion active à cette classe et retient le retrait. Idempotent : false si l'élève était parti ou n'est jamais venu. */
  remove(input: { classroomId: number; studentId: number; removedById: number; at: Date }): Promise<boolean>
  /** L'élève a été retiré de cette classe et n'y est pas revenu. */
  isRemovedFrom(input: { classroomId: number; studentId: number }): Promise<boolean>
  /** Pose left_at sur toutes ses adhésions encore ouvertes (anonymisation, ADR-0036 §4). */
  leaveAll(input: { studentId: number; at: Date }): Promise<void>
}
