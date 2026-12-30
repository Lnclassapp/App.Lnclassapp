import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"

/** Le ciblage du pilote de la Salle de révision est réservé aux admins de l'équipe (ADR-0153). */
export class ManageStudyRoomPilotPolicy {
  call({ actor }: { actor: Actor | null }): Result {
    return actor?.isTeam && actor.teamRole === "admin" ? success() : failure("forbidden")
  }
}
