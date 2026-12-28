import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"

export class UpdateSelfPolicy {
  call({ actor, target }: { actor: Actor | null; target: Pick<User, "id"> }): Result {
    return actor && target.id === actor.userId ? success() : failure("forbidden")
  }
}
