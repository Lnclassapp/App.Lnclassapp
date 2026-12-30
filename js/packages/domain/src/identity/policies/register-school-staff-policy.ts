import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"

export class RegisterSchoolStaffPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor === null ? success() : failure("forbidden", { base: ["already_signed_in"] })
  }
}
