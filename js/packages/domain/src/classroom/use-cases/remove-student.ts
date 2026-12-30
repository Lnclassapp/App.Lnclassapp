import type { Actor } from "../../identity/entities/actor.ts"
import type { User } from "../../identity/entities/user.ts"
import type { UserRepositoryPort } from "../../identity/ports/user-repository-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { Classroom } from "../entities/classroom.ts"
import type { ManageClassroomMembersPolicy } from "../policies/manage-classroom-members-policy.ts"
import type { ClassroomRepositoryPort } from "../ports/classroom-repository-port.ts"
import type { MembershipRepositoryPort } from "../ports/membership-repository-port.ts"
import { author } from "./support.ts"

/** removed : false quand l'élève était déjà retiré (retrait simultané, second envoi) : rien n'a été écrit. */
export type StudentRemoval = { readonly classroom: Classroom; readonly student: User; readonly removed: boolean }

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  memberships: MembershipRepositoryPort
  users: UserRepositoryPort
  policy: ManageClassroomMembersPolicy
  transaction: TransactionPort
  clock: Clock
}

type Input = { actor: Actor | null; classroomPublicId: string; studentPublicId: string }

/** Retirer un élève d'une classe clôt son adhésion et retient le retrait ; son compte reste (ADR-0085 §4.5). */
export class RemoveStudent {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Refus : forbidden (élève, visiteur ; classe archivée, { base: ["classroom_archived"] }), not_found (classe inconnue ou hors du
   * périmètre de l'acteur ; compte inconnu, qui n'est pas un élève, ou ni dans la classe ni retiré d'elle).
   */
  call(input: Input): Promise<Result<StudentRemoval>> {
    return this.#deps.transaction.call(() => this.#remove(input))
  }

  /** Sous le verrou de la classe : deux retraits simultanés passent l'un après l'autre, le second trouve l'élève parti. */
  async #remove({ actor, classroomPublicId, studentPublicId }: Input): Promise<Result<StudentRemoval>> {
    const { classrooms, memberships, users, policy, clock } = this.#deps
    const classroom = await classrooms.lockByPublicId({ publicId: classroomPublicId })
    if (classroom === null) return failure("not_found")
    const allowed = policy.call({ actor, classroom })
    if (!allowed.ok) return allowed
    // UDR-0081 §3.7 : comme ChangeClassroomLink, rien ne bouge dans une classe archivée.
    if (!classroom.isActive) return failure("forbidden", { base: ["classroom_archived"] })

    const student = await users.findByPublicId({ publicId: studentPublicId })
    if (!student?.isStudent) return failure("not_found")

    const membership = { classroomId: classroom.id, studentId: student.id }
    const removed = await memberships.remove({ ...membership, removedById: author(actor).userId, at: clock.now() })
    // Ni dans la classe ni retiré d'elle : l'élève n'existe pas pour qui gère la classe, et son nom ne sort pas.
    if (!removed && !(await memberships.isRemovedFrom(membership))) return failure("not_found")
    return success({ classroom, student, removed })
  }
}
