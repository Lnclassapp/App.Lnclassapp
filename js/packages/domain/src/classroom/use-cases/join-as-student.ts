import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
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
  policy: JoinPolicy
  transaction: TransactionPort
  eventLog?: EventLogPort | null
}

/** Un élève connecté sans classe active entre dans une classe, sans nouveau compte (ADR-0040, ADR-0085). */
export class JoinAsStudent {
  static readonly ALREADY_ENROLLED = { base: ["already_enrolled"] }

  readonly #deps: Dependencies
  readonly #designation: ClassroomDesignation

  constructor(deps: Dependencies) {
    this.#deps = deps
    this.#designation = new ClassroomDesignation(deps)
  }

  /**
   * Du dto, seuls les champs de la classe comptent : linkToken (voie « link »), sinon joinCode (voie « code »), sinon la cascade (voie
   * « standard »). Refus : forbidden (visiteur, rôle, ou raison en base, déjà inscrit compris), not_found (lien qui ne mène plus à une
   * classe ouverte), invalid (classe hors de la cascade), conflict (écriture refusée).
   */
  async call({ actor, dto }: { actor: Actor | null; dto: StudentRegistrationInput }): Promise<Result<Classroom>> {
    // Un visiteur s'inscrit par RegisterStudent ; les autres rôles n'ont pas de classe principale.
    if (!actor?.isStudent) return failure("forbidden")

    return refusable(() => this.#deps.transaction.call(() => this.#join(actor, dto)))
  }

  /** ADR-0040 : une seule classe principale active. L'élève qui en a une le sait d'abord, quelle que soit la classe visée. */
  async #join(actor: Actor, dto: StudentRegistrationInput): Promise<Result<Classroom>> {
    const current = await this.#deps.memberships.primaryFor({ studentId: actor.userId })
    if (current?.isClassroomActive) return failure("forbidden", JoinAsStudent.ALREADY_ENROLLED)

    const destination = await this.#designation.designate(dto)
    if (!destination.ok) return destination
    const allowed = await this.#allowed(actor, destination.value)
    if (!allowed.ok) return allowed
    return this.#move(actor.userId, current, destination.value)
  }

  /** ADR-0085 §4.3 : le retrait ferme la voie standard et celle du code ; seul le lien le lève. */
  async #allowed(actor: Actor, { classroom, via }: ClassroomDestination): Promise<Result> {
    const viaLink = via === ClassroomDesignation.LINK
    const removed = !viaLink && (await this.#deps.memberships.isRemovedFrom({ classroomId: classroom.id, studentId: actor.userId }))
    return this.#deps.policy.call({ actor, classroom, viaLink, removed })
  }

  /** IL-17 : l'adhésion à la classe archivée est close dans la même transaction que la nouvelle ; son échec la rouvre. */
  async #move(studentId: number, current: Membership | null, { classroom, via }: ClassroomDestination): Promise<Result<Classroom>> {
    const { memberships, clock, eventLog } = this.#deps
    const now = clock.now()
    if (current !== null) await memberships.leavePrimary({ studentId, at: now })
    const added = await memberships.addPrimary({ classroomId: classroom.id, studentId, via, at: now })
    if (!added.ok) throw new Refused(added)

    // Le journal ne fait jamais échouer l'adhésion : il rend false, rien n'est levé.
    await eventLog?.record({
      event: new Event({
        name: "classroom_joined",
        userId: studentId,
        role: "student",
        schoolId: classroom.schoolId,
        classroomId: classroom.id,
        occurredAt: now,
        dedupKey: `join:${studentId}:${classroom.id}`,
        properties: { source: via },
      }),
    })
    return success(classroom)
  }
}
