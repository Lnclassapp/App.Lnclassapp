import { db, transaction } from "@lnclass/db"
import type { StudyRoomReportRepositoryPort } from "@lnclass/domain/classroom/ports/study-room-report-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"

/** Signale un message de la Récré sous verrou ; l'unicité (message, auteur) est garantie par la base. */
export class StudyRoomReportRepository implements StudyRoomReportRepositoryPort {
  report({ postId, reporterId }: { postId: number; reporterId: number }): Promise<Result> {
    return transaction<Result>(async () => {
      const post = await db()
        .selectFrom("study_room_posts")
        .select(["id", "hidden_at"])
        .where("id", "=", postId)
        .limit(1)
        .forUpdate()
        .executeTakeFirst()
      if (!post || post.hidden_at) return failure("not_found")

      const now = new Date()
      await db()
        .insertInto("study_room_reports")
        .values({ study_room_post_id: post.id, reporter_id: reporterId, created_at: now, updated_at: now })
        .onConflict((conflict) => conflict.columns(["study_room_post_id", "reporter_id"]).doNothing())
        .execute()
      return success()
    })
  }
}
