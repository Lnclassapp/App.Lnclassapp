import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { ManageStudyRoomPilotPolicy } from "../policies/manage-study-room-pilot-policy.ts"
import type { StudyRoomPilotRepositoryPort } from "../ports/study-room-pilot-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = { targets: StudyRoomPilotRepositoryPort; policy: ManageStudyRoomPilotPolicy }
type Input = { actor: Actor | null; scope: string | null; key: string; enabled: boolean | null }

/** Ouvre ou ferme la Salle de révision à un niveau ou à une classe. */
export class UpdateStudyRoomPilot {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid (portée, valeur), et ceux du dépôt. */
  async call({ actor, scope, key, enabled }: Input): Promise<Result> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if ((scope !== "level" && scope !== "classroom") || enabled === null) return failure("invalid")

    return this.#deps.targets.set({ scope, key, enabled, actorId: author(actor).userId })
  }
}
