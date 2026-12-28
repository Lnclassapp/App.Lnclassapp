import { failure, type Result, success } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { SessionState } from "../entities/session-state.ts"

export class SessionPolicy {
  /** session : trouvée par l'empreinte du jeton, ou null ; actor : null tant que la session n'est pas résolue. */
  call({ actor, session }: { actor: Actor | null; session: SessionState | null }): Result {
    if (session === null) return failure("forbidden")
    return actor && actor.userId !== session.userId ? failure("forbidden") : success()
  }
}
