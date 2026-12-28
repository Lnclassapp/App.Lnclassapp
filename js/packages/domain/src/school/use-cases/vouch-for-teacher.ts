import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { ReferralRepositoryPort } from "../../identity/ports/referral-repository-port.ts"
import type { TeacherMaterialRepositoryPort } from "../../identity/ports/teacher-material-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { JoinRequest } from "../entities/join-request.ts"
import type { VouchPolicy } from "../policies/vouch-policy.ts"
import type { JoinRequestRepositoryPort } from "../ports/join-request-repository-port.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import { joinedByRequest } from "./review-join-request.ts"
import { author } from "./support.ts"

type Dependencies = {
  joinRequests: JoinRequestRepositoryPort
  schools: SchoolRepositoryPort
  referrals: ReferralRepositoryPort
  auditLog: AuditLogPort
  policy: VouchPolicy
  transaction: TransactionPort
  clock: Clock
  /** Le rattaché reçoit sa dernière liste (ADR-0103 §4.4). */
  teacherMaterials: TeacherMaterialRepositoryPort
  eventLog: EventLogPort
}

/** Un enseignant se porte garant d'un collègue en attente, qui est rattaché aussitôt (ADR-0063). */
export class VouchForTeacher {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Hors de son établissement, la demande n'existe pas pour l'acteur (ADR-0028). Refus : not_found, conflict (déjà traitée). */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<JoinRequest>> {
    const { joinRequests, schools, policy, transaction, clock, teacherMaterials, eventLog } = this.#deps
    const request = await joinRequests.findByPublicId({ publicId })
    if (request === null) return failure("not_found")

    const { id, teacherId, schoolId } = request
    if (!policy.call({ actor, request, school: await schools.findById({ id: schoolId }) }).ok) return failure("not_found")
    if (!request.isPending) return failure("conflict", { base: ["already_decided"] })

    const at = clock.now()
    const sponsor = author(actor)
    return transaction.call(async () => {
      const approved = await joinRequests.approve({ id, decidedById: sponsor.userId, via: "sponsor", at })
      if (!approved.ok) return approved

      await teacherMaterials.inherit({ teacherId, schoolId, fromSchoolId: null, at })
      await eventLog.record({ event: joinedByRequest(request, at) })
      await this.#sponsor(sponsor, request, at)
      return success(request)
    })
  }

  /** Un filleul déjà parrainé (par un lien) garde son parrain : le refus du parrainage n'annule pas la validation. */
  async #sponsor(actor: Actor, { publicId, teacherId, schoolId }: JoinRequest, at: Date): Promise<void> {
    const { referrals, auditLog, eventLog } = this.#deps
    const recorded = await referrals.recordReferral({ referrerId: actor.userId, refereeId: teacherId, schoolId, source: "sponsor", at })
    if (recorded.ok) {
      // Le filleul est l'utilisateur du fait. Le journal ne fait jamais échouer la validation.
      await eventLog.record({
        event: new Event({
          name: "referral_signup",
          userId: teacherId,
          role: "teacher",
          schoolId,
          occurredAt: at,
          dedupKey: `referral:${teacherId}`,
          properties: { source: "sponsor", inviter_role: "teacher" },
        }),
      })
    }
    await auditLog.record({
      action: "school.changed",
      actorId: actor.userId,
      at,
      subjectType: "School",
      subjectId: schoolId,
      metadata: { change: "join_request_vouched", join_request: publicId, teacher_id: teacherId },
    })
  }
}
