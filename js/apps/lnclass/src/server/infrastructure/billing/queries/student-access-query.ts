import { db } from "@lnclass/db"
import { Access } from "@lnclass/domain/billing/entities/access"
import type { StudentAccessPort } from "@lnclass/domain/billing/ports/student-access-port"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"

/** L'accès d'un élève (gratuit, abonné, bloqué), lu sur la création de son compte et ses cartes activées. */
export class StudentAccessQuery implements StudentAccessPort {
  /** Hors élève ou compte inconnu : accès sans limite, jamais un accès « gratuit » dont les jours s'épuiseraient. */
  async call({ studentId, at }: { studentId: number; at: Date }): Promise<Access> {
    const user = await db().selectFrom("users").where("id", "=", studentId).select(["role", "created_at"]).executeTakeFirst()
    if (user?.role !== "student") return Access.unrestricted()

    const { until } = await db()
      .selectFrom("billing_activation_cards")
      .where("student_id", "=", studentId)
      .where("state", "=", "activated")
      .select(({ fn }) => fn.max("valid_until").as("until"))
      .executeTakeFirstOrThrow()
    return Access.for({ accountCreatedOn: toCalendarDate(user.created_at), today: toCalendarDate(at), subscribedUntil: until })
  }
}
