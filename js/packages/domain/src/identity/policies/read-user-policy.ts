import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"

export type ReadUserAccess = { readonly showContact: boolean }
type Facts = { actor: Actor | null; target?: Pick<User, "id" | "isStudent"> | null; teachesTarget?: boolean }

export class ReadUserPolicy {
  /** target : absent pour une recherche ; teachesTarget : élève d'une classe active qu'il enseigne. */
  call({ actor, target = null, teachesTarget = false }: Facts): Result<ReadUserAccess> {
    if (actor === null) return failure("forbidden")
    if (actor.isTeam || target?.id === actor.userId) return success({ showContact: true })
    if (actor.isTeacher && target?.isStudent && teachesTarget) return success({ showContact: false })
    return failure("forbidden")
  }
}
