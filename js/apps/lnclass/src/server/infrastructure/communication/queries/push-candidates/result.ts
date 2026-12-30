import { db } from "@lnclass/db"
import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { LastActivity } from "./last-activity.ts"
import { Subscribers } from "./subscribers.ts"

const WINDOW = 24 * 3_600_000
/** La fermeture écrit la dernière activité (completed_at) quelques instants avant ou après l'événement : ce n'est pas un retour. */
const SAME_VISIT = 60_000

/** publicId : celui de la session. */
type Event = { userId: number; publicId: string; at: Date; material: string }

/** Copies rendues hors ligne, reçues dans les 24 h. */
const copies = (userIds: readonly number[] | null, now: Date): Promise<Event[]> =>
  db()
    .selectFrom("exercise_sessions")
    .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .where("exercise_sessions.student_id", "in", Subscribers.ids(userIds))
    .where("exercise_sessions.status", "=", "completed")
    .where("exercise_sessions.received_at", ">=", new Date(now.getTime() - WINDOW))
    .where("exercise_sessions.received_at", "<=", now)
    .orderBy("exercise_sessions.id")
    .select((eb) => [
      "exercise_sessions.student_id as userId",
      "exercise_sessions.public_id as publicId",
      eb.ref("exercise_sessions.received_at").$notNull().as("at"),
      "materials.name as material",
    ])
    .execute()

const medals = (userIds: readonly number[] | null, now: Date): Promise<Event[]> =>
  db()
    .selectFrom("exercise_badges")
    .innerJoin("exercise_sessions", "exercise_sessions.id", "exercise_badges.exercise_session_id")
    .innerJoin("exercises", "exercises.id", "exercise_badges.exercise_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .where("exercise_badges.student_id", "in", Subscribers.ids(userIds))
    .where("exercise_badges.awarded_at", ">=", new Date(now.getTime() - WINDOW))
    .where("exercise_badges.awarded_at", "<=", now)
    .orderBy("exercise_badges.id")
    .select([
      "exercise_badges.student_id as userId",
      "exercise_sessions.public_id as publicId",
      "exercise_badges.awarded_at as at",
      "materials.name as material",
    ])
    .execute()

/**
 * Motif result : copie rendue hors ligne reçue depuis moins de 24 h, ou médaille obtenue depuis moins de 24 h, pour un élève non
 * revenu depuis (envoi dès l'événement, ADR-0147 amendement II). La copie prime sur la médaille de la même session.
 */
export class Result implements PushCandidatesPort {
  readonly #lastActivity: LastActivity

  constructor({ lastActivity = new LastActivity() }: { lastActivity?: LastActivity } = {}) {
    this.#lastActivity = lastActivity
  }

  async for({ now, userIds = null }: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const received = (await copies(userIds, now)).map((event) => ({ ...event, kind: "copy" }))
    const known = new Set(received.map((event) => event.publicId))
    const events = [...received]
    for (const event of await medals(userIds, now)) {
      if (known.has(event.publicId)) continue
      known.add(event.publicId)
      events.push({ ...event, kind: "medal" })
    }
    if (events.length === 0) return []

    const lastActive = await this.#lastActivity.at({ userIds: [...new Set(events.map((event) => event.userId))] })
    return events.flatMap(({ userId, publicId, at, material, kind }) => {
      if ((lastActive.get(userId) ?? at).getTime() > at.getTime() + SAME_VISIT) return []
      return [
        new PushCandidate({
          userId,
          motive: "result",
          objectKey: `result:${publicId}`,
          url: `/sessions/${publicId}/result`,
          variables: { kind, material },
          validUntil: new Date(at.getTime() + WINDOW),
        }),
      ]
    })
  }
}
