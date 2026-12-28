import { StudyRoomFact } from "../../analytics/entities/study-room-fact.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { charLength } from "../../school/entities/ruby-text.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { PrivateStudyRoomCreated, PrivateStudyRoomRepositoryPort } from "../ports/private-study-room-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  rooms: Pick<PrivateStudyRoomRepositoryPort, "create">
  /** Un élève dont une classe est au pilote. */
  policy: (input: { actor: Actor | null }) => Promise<boolean>
  eventLog: EventLogPort
  clock: Clock
}

const NAME_MAX = 80

export class CreatePrivateStudyRoom {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid (nom hors de 1 à 80 caractères), et ceux du dépôt. */
  async call({ actor, name }: { actor: Actor | null; name: string }): Promise<Result<PrivateStudyRoomCreated>> {
    if (!(await this.#deps.policy({ actor }))) return failure("forbidden")
    if (name === "" || charLength(name) > NAME_MAX) return failure("invalid")

    const owner = author(actor)
    const created = await this.#deps.rooms.create({ ownerId: owner.userId, name })
    if (created.ok) await this.#record(owner, created.value)
    return created
  }

  /** Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, la salle reste créée. */
  async #record({ userId, schoolId, role }: Actor, room: PrivateStudyRoomCreated): Promise<void> {
    await this.#deps.eventLog.record({
      event: StudyRoomFact.event({
        name: "study_room_created",
        userId,
        schoolId,
        role,
        kind: "private",
        size: 1,
        at: this.#deps.clock.now(),
        dedupKey: `srcreated:${room.id}`,
      }),
    })
  }
}
