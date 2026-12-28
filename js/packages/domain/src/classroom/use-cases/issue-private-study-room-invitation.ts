import type { Actor } from "../../identity/entities/actor.ts"
import { charLength } from "../../school/entities/ruby-text.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { PrivateStudyRoomPolicy } from "../policies/private-study-room-policy.ts"
import type { IssuedStudyRoomInvitation, PrivateStudyRoomRepositoryPort } from "../ports/private-study-room-repository-port.ts"

type Dependencies = {
  rooms: Pick<PrivateStudyRoomRepositoryPort, "issue">
  clock: Clock
  /** Jugée par le dépôt, sous le verrou de la salle. */
  policy: (typeof PrivateStudyRoomPolicy)["manage"]
}

type Input = {
  actor: Actor
  roomId: string
  role: string | null
  /** Le nom montré d'un professeur (1 à 80 caractères) ; oublié pour un élève. */
  guestName: string | null
}

const VALIDITY_MS = 7 * 86_400_000
const GUEST_NAME_MAX = 80

export class IssuePrivateStudyRoomInvitation {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : invalid (rôle, nom du professeur), et ceux du dépôt. */
  async call({ actor, roomId, role, guestName }: Input): Promise<Result<IssuedStudyRoomInvitation>> {
    if (role !== "student" && role !== "teacher") return failure("invalid")
    const name = role === "student" ? null : (guestName ?? "")
    if (name !== null && (name === "" || charLength(name) > GUEST_NAME_MAX)) return failure("invalid")

    const { rooms, clock, policy } = this.#deps
    const expiresAt = new Date(clock.now().getTime() + VALIDITY_MS)
    return rooms.issue({ actor, roomId, role, guestName: name, expiresAt, policy })
  }
}
