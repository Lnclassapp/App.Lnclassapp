import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { InviteClassmatesPolicy } from "../policies/invite-classmates-policy.ts"
import type { InviteCodeRepositoryPort } from "../ports/invite-code-repository-port.ts"
import { author } from "./support.ts"

export type ClassmatesInvitation = {
  readonly classroomName: string
  readonly schoolName: string
  readonly linkToken: string
  readonly code: string
}

/** La classe principale active de l'élève. */
export type InvitingClassroom = { readonly name: string; readonly schoolName: string; readonly linkToken: string }

type Dependencies = { inviteCodes: InviteCodeRepositoryPort; policy: InviteClassmatesPolicy }

/** L'élève partage le lien de sa classe avec son propre code d'invitation. */
export class InviteClassmates {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, not_found (sans classe active), unavailable. */
  async call({ actor, classroom }: { actor: Actor | null; classroom: InvitingClassroom | null }): Promise<Result<ClassmatesInvitation>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (classroom === null) return failure("not_found")
    const code = await this.#deps.inviteCodes.codeFor({ studentId: author(actor).userId })
    if (!code.ok) return code

    const { name, schoolName, linkToken } = classroom
    return success({ classroomName: name, schoolName, linkToken, code: code.value })
  }
}
