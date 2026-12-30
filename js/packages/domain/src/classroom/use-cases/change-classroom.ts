import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { StudentRegistrationInput } from "../dtos/student-registration-input.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { Membership } from "../entities/membership.ts"
import type { JoinPolicy } from "../policies/join-policy.ts"
import type { MembershipRepositoryPort } from "../ports/membership-repository-port.ts"
import { ClassroomDesignation, type ClassroomDesignationDependencies, type ClassroomDestination } from "./classroom-designation.ts"
import { Refused, refusable } from "./support.ts"

type Dependencies = ClassroomDesignationDependencies & {
  memberships: MembershipRepositoryPort
  auditLog: AuditLogPort
  policy: JoinPolicy
  transaction: TransactionPort
}

type Input = { actor: Actor | null; dto: StudentRegistrationInput; ip?: string | null }

/** Un élève dont la classe est active en change lui-même (ADR-0095). */
export class ChangeClassroom {
  static readonly ACTION = "classroom.student_moved"
  static readonly NO_ACTIVE_CLASSROOM = { base: ["no_active_classroom"] }
  static readonly SAME_CLASSROOM = { base: ["same_classroom"] }
  /**
   * « Une seule classe active » tient à l'index index_classroom_students_one_active_primary : une course entre deux classes (deux onglets)
   * fait échouer la seconde adhésion ; l'élève lit un « Réessaie » neutre.
   */
  static readonly CONFLICT = { base: ["change_conflict"] }

  readonly #deps: Dependencies
  readonly #designation: ClassroomDesignation

  constructor(deps: Dependencies) {
    this.#deps = deps
    this.#designation = new ClassroomDesignation(deps)
  }

  /**
   * dto : linkToken (voie « link »), sinon la cascade (voie « standard »). ip : gardée dans la trace (ADR-0050), effacée après coup
   * (ADR-0080). Rend la classe d'arrivée. Refus : forbidden (rôle, no_active_classroom, raison de JoinPolicy, classroom_archived),
   * invalid (same_classroom, classe hors cascade), not_found (lien mort), conflict (change_conflict).
   */
  async call({ actor, dto, ip = null }: Input): Promise<Result<Classroom>> {
    if (!actor?.isStudent) return failure("forbidden")

    return refusable(() => this.#deps.transaction.call(() => this.#change(actor, dto, ip)))
  }

  /**
   * La classe d'arrivée est verrouillée avant de lire la classe actuelle : un second envoi simultané vers la même classe attend le
   * premier, puis lit la nouvelle classe et tombe sur same_classroom.
   */
  async #change(actor: Actor, dto: StudentRegistrationInput, ip: string | null): Promise<Result<Classroom>> {
    const designated = await this.#designation.designate(dto)
    if (!designated.ok) return designated
    const destination = designated.value

    const current = await this.#deps.memberships.primaryFor({ studentId: actor.userId })
    if (!current?.isClassroomActive) return failure("forbidden", ChangeClassroom.NO_ACTIVE_CLASSROOM)
    if (current.classroomId === destination.classroom.id) return failure("invalid", ChangeClassroom.SAME_CLASSROOM)

    const allowed = await this.#allowed(actor, destination)
    if (!allowed.ok) return allowed
    return this.#move(actor.userId, current, destination, ip)
  }

  /** ADR-0085 §4.3 : le retrait ne ferme que la voie standard ; le lien le lève. */
  async #allowed(actor: Actor, { classroom, via }: ClassroomDestination): Promise<Result> {
    const viaLink = via === ClassroomDesignation.LINK
    const removed = !viaLink && (await this.#deps.memberships.isRemovedFrom({ classroomId: classroom.id, studentId: actor.userId }))
    return this.#deps.policy.call({ actor, classroom, viaLink, removed })
  }

  /**
   * ADR-0095 §4.2 : un départ, pas un retrait (left_at seul) ; la trace distingue le départ volontaire d'un archivage. Rien à quitter
   * (adhésion close entre-temps) ou nouvelle adhésion refusée : tout est annulé.
   */
  async #move(
    studentId: number,
    current: Membership,
    { classroom, via }: ClassroomDestination,
    ip: string | null,
  ): Promise<Result<Classroom>> {
    const { memberships, auditLog, clock } = this.#deps
    const now = clock.now()
    const left = await memberships.leavePrimary({ studentId, at: now })
    if (!left) throw new Refused(failure("forbidden", ChangeClassroom.NO_ACTIVE_CLASSROOM))
    const added = await memberships.addPrimary({ classroomId: classroom.id, studentId, via, at: now })
    if (!added.ok) throw new Refused(failure("conflict", ChangeClassroom.CONFLICT))

    await auditLog.record({
      action: ChangeClassroom.ACTION,
      actorId: studentId,
      at: now,
      ip,
      subjectType: "User",
      subjectId: studentId,
      metadata: {
        from_classroom_id: current.classroomId,
        to_classroom_id: classroom.id,
        to_school_id: classroom.schoolId,
        via,
      },
    })
    return success(classroom)
  }
}
