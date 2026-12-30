import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"

/** Un compte seulement décrit (l'affichage du geste) n'a pas d'id. */
type Target = Pick<User, "isStudent" | "isTeam"> & { readonly id: number | null }

// Matrice de l'ADR-0038 : admin et field émettent, content jamais. Le code d'un membre de l'équipe ouvre un compte
// privilégié : seul l'admin l'émet, comme lui seul réinitialise le second facteur (B-001).
const TEAM_ISSUERS: readonly (string | null)[] = ["admin", "field"]

export class IssuePinRecoveryCodePolicy {
  /** teachesTarget : élève d'une classe active qu'il enseigne. */
  call({ actor, target, teachesTarget = false }: { actor: Actor | null; target: Target; teachesTarget?: boolean }): Result {
    if (actor === null) return failure("forbidden")
    if (actor.isTeacher && target.isStudent && teachesTarget) return success()
    return teamIssues(actor, target) ? success() : failure("forbidden")
  }
}

function teamIssues(actor: Actor, target: Target): boolean {
  if (!actor.isTeam || !TEAM_ISSUERS.includes(actor.teamRole) || target.id === actor.userId) return false
  return !target.isTeam || actor.teamRole === "admin"
}
