import { StudyRoomFact, type StudyRoomFactKind } from "../../analytics/entities/study-room-fact.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { StudyRoomReportRepositoryPort } from "../ports/study-room-report-repository-port.ts"

type Dependencies = {
  policy: (reporterId: number) => boolean
  reports: StudyRoomReportRepositoryPort
  eventLog: EventLogPort
  clock: Clock
}

type Input = {
  postId: number
  reporterId: number
  /** Le signalant. */
  actor: Actor
  /** Genre de la salle, posé par le serveur. */
  kind: string
  /** La classe d'une salle officielle. */
  classroomId?: number | null
}

const isKind = (kind: string): kind is StudyRoomFactKind => (StudyRoomFact.KINDS as readonly string[]).includes(kind)

export class ReportStudyRoomPost {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid (genre de salle hors liste : rien n'est signalé), not_found (message absent ou masqué). */
  async call({ postId, reporterId, actor, kind, classroomId = null }: Input): Promise<Result> {
    if (!this.#deps.policy(reporterId)) return failure("forbidden")
    if (!isKind(kind)) return failure("invalid", { kind: ["inclusion"] })

    const reported = await this.#deps.reports.report({ postId, reporterId })
    if (reported.ok) await this.#record(postId, actor, kind, classroomId)
    return reported
  }

  /** Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, le signalement reste enregistré. */
  async #record(postId: number, { userId, schoolId, role }: Actor, kind: StudyRoomFactKind, classroomId: number | null): Promise<void> {
    await this.#deps.eventLog.record({
      event: StudyRoomFact.event({
        name: "study_room_reported",
        userId,
        schoolId,
        role,
        kind,
        classroomId,
        at: this.#deps.clock.now(),
        dedupKey: `srrep:${postId}:${userId}`,
      }),
    })
  }
}
