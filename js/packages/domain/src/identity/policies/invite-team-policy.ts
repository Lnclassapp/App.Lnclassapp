import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

export class InviteTeamPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && actor.teamRole === "admin" ? success() : failure("forbidden")
  }
}
