import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { TeacherMaterialRepositoryPort } from "../../identity/ports/teacher-material-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { JoinRequest } from "../entities/join-request.ts"
import type { ManageSchoolPolicy } from "../policies/manage-school-policy.ts"
import type { JoinRequestRepositoryPort } from "../ports/join-request-repository-port.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"
import type { TeacherDepartureRepositoryPort } from "../ports/teacher-departure-repository-port.ts"
import { author } from "./support.ts"

const DECISIONS = ["approve", "reject"] as const
type Decision = (typeof DECISIONS)[number]
const isDecision = (value: string): value is Decision => DECISIONS.some((decision) => decision === value)

type Dependencies = {
  joinRequests: JoinRequestRepositoryPort
  auditLog: AuditLogPort
  policy: ManageSchoolPolicy
  transaction: TransactionPort
  clock: Clock
  /** Le rattaché reçoit sa dernière liste (ADR-0103 §4.4). */
  teacherMaterials: TeacherMaterialRepositoryPort
  schools: SchoolRepositoryPort
  departures: TeacherDepartureRepositoryPort
  /** Facultatif : school_joined à la validation. */
  eventLog?: EventLogPort | null
}

/** L'équipe valide ou refuse la demande d'un enseignant inscrit sans code (ADR-0063). */
export class ReviewJoinRequest {
  static readonly DECISIONS = DECISIONS
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * decision : « approve » ou « reject ». Refus : forbidden, invalid, not_found, conflict (déjà traitée ; à la validation :
   * école inactive [base school_inactive] ou départ ouvert [base departure_open]).
   */
  async call(input: { actor: Actor | null; publicId: string; decision: string }): Promise<Result<JoinRequest>> {
    const { joinRequests, policy, transaction, clock } = this.#deps
    const { actor, publicId, decision } = input
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!isDecision(decision)) return failure("invalid", { decision: ["inclusion"] })

    const request = await joinRequests.findByPublicId({ publicId })
    if (request === null) return failure("not_found")
    if (!request.isPending) return failure("conflict", { base: ["already_decided"] })

    const unavailable = await this.#unavailableForApproval(request, decision)
    if (unavailable) return unavailable

    const at = clock.now()
    return transaction.call(async () => {
      const decided = await this.#decide(request, decision, author(actor), at)
      if (!decided.ok) return decided

      await this.#record(author(actor), request, decision === "approve" ? "join_request_approved" : "join_request_rejected", at)
      return success(request)
    })
  }

  /** Valider rattache : l'école doit être active et l'enseignant sans départ ouvert (refuser reste toujours possible). */
  async #unavailableForApproval({ teacherId, schoolId }: JoinRequest, decision: Decision): Promise<Failure | null> {
    const { schools, departures } = this.#deps
    if (decision !== "approve") return null
    if (!(await schools.findById({ id: schoolId }))?.isActive) return failure("conflict", { base: ["school_inactive"] })
    if ((await departures.openFor({ teacherId, schoolId })) === null) return null
    return failure("conflict", { base: ["departure_open"] })
  }

  async #decide(request: JoinRequest, decision: Decision, actor: Actor, at: Date): Promise<Result> {
    const { joinRequests, teacherMaterials } = this.#deps
    const { id, teacherId, schoolId } = request
    if (decision === "reject") return joinRequests.reject({ id, decidedById: actor.userId, at })

    const approved = await joinRequests.approve({ id, decidedById: actor.userId, via: "team", at })
    if (approved.ok) {
      await teacherMaterials.inherit({ teacherId, schoolId, fromSchoolId: null, at })
      await this.#deps.eventLog?.record({ event: joinedByRequest(request, at) })
    }
    return approved
  }

  async #record(actor: Actor, request: JoinRequest, change: string, at: Date): Promise<void> {
    await this.#deps.auditLog.record({
      action: "school.changed",
      actorId: actor.userId,
      at,
      subjectType: "School",
      subjectId: request.schoolId,
      metadata: { change, join_request: request.publicId, teacher_id: request.teacherId },
    })
  }
}

/** school_joined (ADR-0154), voie « request » : l'enseignant rattaché est l'utilisateur du fait. Le journal ne fait jamais échouer la validation. */
export const joinedByRequest = ({ teacherId, schoolId }: JoinRequest, at: Date): Event =>
  new Event({
    name: "school_joined",
    userId: teacherId,
    role: "teacher",
    schoolId,
    occurredAt: at,
    dedupKey: `school:${teacherId}:${schoolId}`,
    properties: { via: "request" },
  })
