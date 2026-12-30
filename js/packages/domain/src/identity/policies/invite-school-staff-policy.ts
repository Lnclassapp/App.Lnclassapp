import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

const TEAM_ROLES: readonly (string | null)[] = ["admin", "field"]

export class InviteSchoolStaffPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && TEAM_ROLES.includes(actor.teamRole) ? success() : failure("forbidden")
  }
}
