import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { Classroom } from "../entities/classroom.ts"
import type { ManageClassroomMembersPolicy } from "../policies/manage-classroom-members-policy.ts"
import type { ClassroomRepositoryPort, LinkAndCode } from "../ports/classroom-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  classrooms: ClassroomRepositoryPort
  auditLog: AuditLogPort
  policy: ManageClassroomMembersPolicy
  transaction: TransactionPort
  clock: Clock
}

type Input = { actor: Actor | null; publicId: string }

/** Le lien et le code d'une classe changent d'un seul geste ; les anciens sont invalides aussitôt. */
export class ChangeClassroomLink {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Rend la classe avec son nouveau lien et son nouveau code. Refus : not_found, forbidden (y compris { base: ["classroom_archived"] }). */
  call(input: Input): Promise<Result<Classroom>> {
    return this.#deps.transaction.call(() => this.#change(input))
  }

  /** Le verrou est celui de l'adhésion : un élève qui entre par l'ancien lien ou l'ancien code passe avant ou est refusé, jamais entre deux. */
  async #change({ actor, publicId }: Input): Promise<Result<Classroom>> {
    const { classrooms, auditLog, policy, clock } = this.#deps
    const classroom = await classrooms.lockByPublicId({ publicId })
    if (classroom === null) return failure("not_found")
    const allowed = policy.call({ actor, classroom })
    if (!allowed.ok) return allowed
    if (!classroom.isActive) return failure("forbidden", { base: ["classroom_archived"] })

    const renewed = await classrooms.regenerateLinkAndCode({ id: classroom.id })
    // Ni le jeton ni le code dans le journal : qui, quelle classe, quand.
    await auditLog.record({
      action: "school.changed",
      actorId: author(actor).userId,
      at: clock.now(),
      subjectType: "School",
      subjectId: classroom.schoolId,
      metadata: { change: "classroom_link_and_code_changed", classroom_public_id: classroom.publicId },
    })
    return success(withLinkAndCode(classroom, renewed))
  }
}

/** Les champs requis d'une classe sont des accesseurs : ils ne se recopient pas par décomposition. */
const withLinkAndCode = (classroom: Classroom, renewed: LinkAndCode): Classroom => {
  const { id, publicId, schoolId, levelId, schoolYear } = classroom
  return new Classroom({ ...classroom, id, publicId, schoolId, levelId, schoolYear, ...renewed })
}
