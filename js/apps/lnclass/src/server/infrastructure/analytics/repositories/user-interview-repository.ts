import { type AnalyticsUserInterviewsTable, db, sql } from "@lnclass/db"
import { UserInterview } from "@lnclass/domain/analytics/entities/user-interview"
import type { UserInterviewPort } from "@lnclass/domain/analytics/ports/user-interview-port"
import type { Selectable } from "kysely"

/** Suivi d'entretien par l'équipe : une ligne par utilisateur. */
export class UserInterviewRepository implements UserInterviewPort {
  async find({ userId }: { userId: number }): Promise<UserInterview | null> {
    const row = await db().selectFrom("analytics_user_interviews").where("user_id", "=", userId).selectAll().executeTakeFirst()
    return row ? toInterview(row) : null
  }

  /**
   * Upsert colonne par colonne : seules les dates et les notes présentes sont écrites, avec l'auteur et l'instant. Une entité lue avant
   * l'écriture d'un autre équipier n'efface donc pas son étape ; "" est un effacement voulu des notes.
   * Avec expectedUpdatedAt (null : aucune ligne lue), l'écriture est conditionnelle : null si elle est perdue.
   */
  async save({
    interview,
    expectedUpdatedAt,
  }: {
    interview: UserInterview
    expectedUpdatedAt?: Date | null
  }): Promise<UserInterview | null> {
    const { userId, contactedAt, interviewedAt, notes } = interview
    const values = {
      ...(contactedAt && { contacted_at: contactedAt }),
      ...(interviewedAt && { interviewed_at: interviewedAt }),
      ...(notes !== null && { notes }),
      updated_by_id: interview.updatedById,
      updated_at: interview.updatedAt ?? new Date(),
    }
    const insert = db()
      .insertInto("analytics_user_interviews")
      .values({ user_id: userId, created_at: sql<Date>`CURRENT_TIMESTAMP`, ...values })
      .returning("id")
    const row =
      expectedUpdatedAt === undefined
        ? await insert.onConflict((conflict) => conflict.column("user_id").doUpdateSet(values)).executeTakeFirst()
        : expectedUpdatedAt === null
          ? await insert.onConflict((conflict) => conflict.column("user_id").doNothing()).executeTakeFirst()
          : await db()
              .updateTable("analytics_user_interviews")
              .set(values)
              .where("user_id", "=", userId)
              // Rails écrit des microsecondes, une Date n'en porte pas : la version se compare à la milliseconde.
              .where(sql`date_trunc('milliseconds', updated_at)`, "=", expectedUpdatedAt)
              .returning("id")
              .executeTakeFirst()
    return row ? this.find({ userId }) : null
  }
}

const toInterview = (row: Selectable<AnalyticsUserInterviewsTable>): UserInterview =>
  new UserInterview({
    userId: row.user_id,
    contactedAt: row.contacted_at,
    interviewedAt: row.interviewed_at,
    notes: row.notes,
    updatedById: row.updated_by_id,
    updatedAt: row.updated_at,
  })
