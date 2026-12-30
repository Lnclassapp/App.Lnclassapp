import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Event } from "../entities/event.ts"

/** Tout compte connecté, élève compris, écrit un fait d'usage sur son propre compte. */
export class RecordOwnUsagePolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor && Event.ROLES.includes(actor.role) ? success() : failure("forbidden")
  }
}
