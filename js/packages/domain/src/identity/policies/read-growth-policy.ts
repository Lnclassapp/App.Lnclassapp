import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

export class ReadGrowthPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam ? success() : failure("forbidden")
  }
}
