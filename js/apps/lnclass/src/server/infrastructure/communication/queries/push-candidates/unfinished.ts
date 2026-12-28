import { db } from "@lnclass/db"
import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { Subscribers } from "./subscribers.ts"

const IDLE = 24 * 3_600_000
const LIFETIME = 7 * IDLE

/** Motif unfinished : session d'exercice ouverte depuis plus de 24 h, sans réponse depuis 24 h, commencée il y a moins de 7 jours. */
export class Unfinished implements PushCandidatesPort {
  async for({ now, userIds = null }: { now: Date; userIds?: readonly number[] | null }): Promise<PushCandidate[]> {
    const idleSince = new Date(now.getTime() - IDLE)
    const sessions = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .where("exercise_sessions.student_id", "in", Subscribers.ids(userIds))
      .where("exercise_sessions.status", "=", "started")
      .where("exercise_sessions.started_at", ">=", new Date(now.getTime() - LIFETIME + 1000))
      .where("exercise_sessions.started_at", "<=", idleSince)
      .where("exercise_sessions.id", "not in", (eb) =>
        eb.selectFrom("question_attempts").where("answered_at", ">=", idleSince).select("exercise_session_id"),
      )
      .orderBy("exercise_sessions.id")
      .select([
        "exercise_sessions.student_id as userId",
        "exercise_sessions.public_id as publicId",
        "exercise_sessions.started_at as startedAt",
        "materials.name as material",
      ])
      .execute()
    return sessions.map(
      ({ userId, publicId, startedAt, material }) =>
        new PushCandidate({
          userId,
          motive: "unfinished",
          objectKey: `unfinished:${publicId}`,
          url: `/sessions/${publicId}`,
          variables: { material },
          validUntil: new Date(startedAt.getTime() + LIFETIME),
        }),
    )
  }
}
