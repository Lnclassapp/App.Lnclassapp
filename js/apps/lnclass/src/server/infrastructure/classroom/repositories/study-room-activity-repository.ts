import { db, jsonb, type StudyRoomPostsTable, transaction } from "@lnclass/db"
import type { StudyRoomQuestionRow } from "@lnclass/domain/classroom/use-cases/schedule-study-room-session"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Insertable } from "kysely"
import type { StudyRoomAccess } from "../queries/study-room-access-query.ts"
import { lockStudyRoomSession } from "./study-room-session-lock.ts"

type NewSession = {
  title: string
  instructions: string
  startsAt: Date
  endsAt: Date
  source: { course: { id: number }; sheet: { domId: string }; exercisePublicIds: string[] } | null
  questions: readonly StudyRoomQuestionRow[]
}
type NewPost = Pick<Insertable<StudyRoomPostsTable>, "kind" | "body"> & { replyToId?: number | null; sessionId?: number | null }
type Moderation = { postId: number; moderatorId: number; at: Date }

/** Les écritures que les contrôleurs de Rails font eux-mêmes : séances, participations, messages et modération. */
export class StudyRoomActivityRepository {
  /** `room.with_lock` : à prendre dans une transaction ; false si la salle n'existe plus. */
  async lockRoom({ isOfficial, room }: StudyRoomAccess): Promise<boolean> {
    const table = isOfficial ? "classrooms" : "private_study_rooms"
    return (await db().selectFrom(table).select("id").where("id", "=", room.id).forUpdate().executeTakeFirst()) !== undefined
  }

  schedule(access: StudyRoomAccess, { title, instructions, startsAt, endsAt, source, questions }: NewSession) {
    const now = new Date()
    return db()
      .insertInto("study_room_sessions")
      .values({
        ...access.scope,
        ...access.attribution({ account: "organizer_id", invitation: "organizer_invitation_id" }),
        public_id: newPublicId(),
        title,
        instructions,
        starts_at: startsAt,
        ends_at: endsAt,
        course_id: source?.course.id ?? null,
        sheet_key: source?.sheet.domId ?? null,
        exercise_public_ids: source?.exercisePublicIds ?? [],
        custom_questions: jsonb(questions),
        created_at: now,
        updated_at: now,
      })
      .returning(["id", "public_id", "ends_at"])
      .executeTakeFirstOrThrow()
  }

  /** Une seule inscription par élève. Refus : not_found, expired (séance terminée), forbidden (retiré par un professeur). */
  join({ sessionId, studentId }: { sessionId: number; studentId: number }): Promise<Result> {
    return transaction<Result>(async () => {
      const session = await lockStudyRoomSession(sessionId)
      if (!session) return failure("not_found")
      const now = new Date()
      if (now >= session.ends_at) return failure("expired")
      const participation = await db()
        .selectFrom("study_room_participations")
        .select("removed_at")
        .where("study_room_session_id", "=", sessionId)
        .where("student_id", "=", studentId)
        .executeTakeFirst()
      if (participation) return participation.removed_at ? failure("forbidden") : success()
      await db()
        .insertInto("study_room_participations")
        .values({ study_room_session_id: sessionId, student_id: studentId, created_at: now, updated_at: now })
        .execute()
      return success()
    })
  }

  /** Le premier retrait compte : l'heure et l'auteur ne changent plus. Refus : not_found. */
  remove(input: { sessionId: number; studentPublicId: string; removedById: number }): Promise<Result> {
    const { sessionId, studentPublicId, removedById } = input
    return transaction<Result>(async () => {
      if (!(await lockStudyRoomSession(sessionId))) return failure("not_found")
      const participation = await db()
        .selectFrom("study_room_participations as participation")
        .innerJoin("users", "users.id", "participation.student_id")
        .select(["participation.id", "participation.removed_at"])
        .where("participation.study_room_session_id", "=", sessionId)
        .where("users.public_id", "=", studentPublicId)
        .executeTakeFirst()
      if (!participation) return failure("not_found")
      if (participation.removed_at) return success()
      const now = new Date()
      await db()
        .updateTable("study_room_participations")
        .set({ removed_at: now, removed_by_id: removedById, updated_at: now })
        .where("id", "=", participation.id)
        .execute()
      return success()
    })
  }

  async post(access: StudyRoomAccess, { kind, body, replyToId = null, sessionId = null }: NewPost): Promise<void> {
    const now = new Date()
    await db()
      .insertInto("study_room_posts")
      .values({
        ...access.scope,
        ...access.attribution({ account: "author_id", invitation: "author_invitation_id" }),
        public_id: newPublicId(),
        kind,
        body,
        reply_to_id: replyToId,
        study_room_session_id: sessionId,
        created_at: now,
        updated_at: now,
      })
      .execute()
  }

  /** Retire un message ; déjà retiré, il garde son premier modérateur. */
  async hide({ postId, moderatorId, at }: Moderation): Promise<void> {
    await db()
      .updateTable("study_room_posts")
      .set({ hidden_at: at, hidden_by_id: moderatorId, updated_at: at })
      .where("id", "=", postId)
      .where("hidden_at", "is", null)
      .execute()
  }

  async mute(input: { classroomId: number; studentId: number; teacherId: number; until: Date }): Promise<void> {
    const now = new Date()
    const change = { teacher_id: input.teacherId, expires_at: input.until, updated_at: now }
    await db()
      .insertInto("study_room_mutes")
      .values({ classroom_id: input.classroomId, student_id: input.studentId, created_at: now, ...change })
      .onConflict((conflict) => conflict.columns(["classroom_id", "student_id"]).doUpdateSet(change))
      .execute()
  }

  /** L'équipe retire le message signalé (hide) ou classe seulement ses signalements. Refus : not_found (rien à traiter). */
  resolveReports({ postId, moderatorId, at, hide }: Moderation & { hide: boolean }): Promise<Result> {
    return transaction<Result>(async () => {
      await db().selectFrom("study_room_posts").select("id").where("id", "=", postId).forUpdate().executeTakeFirst()
      const resolved = await db()
        .updateTable("study_room_reports")
        .set({ resolved_at: at, resolved_by_id: moderatorId, updated_at: at })
        .where("study_room_post_id", "=", postId)
        .where("resolved_at", "is", null)
        .returning("id")
        .execute()
      if (resolved.length === 0) return failure("not_found")
      if (hide) await this.hide({ postId, moderatorId, at })
      return success()
    })
  }

  postByPublicId(publicId: string) {
    return db().selectFrom("study_room_posts").select("id").where("public_id", "=", publicId).executeTakeFirst()
  }
}
