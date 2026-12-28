import { db } from "@lnclass/db"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { systemClock } from "@lnclass/domain/shared/clock"

export type PushProfileState = "hidden" | "off" | "on"

const isSubscribed = async (studentId: number): Promise<boolean> =>
  (await db().selectFrom("push_subscriptions").where("user_id", "=", studentId).select("id").limit(1).executeTakeFirst()) !== undefined

/** La carte d'invitation aux notifications (sous un résultat réussi) et l'état de la ligne « Notifications » du profil (ADR-0146 §4.4). */
export class PushInvitationQuery {
  /** shell : la page tourne dans la coque Android, reconnue par l'appelant. */
  async show(input: { studentId: number; scorePercent: number; shell?: boolean; now?: Date }): Promise<boolean> {
    const { studentId, scorePercent, shell = false, now = systemClock.now() } = input
    if (shell || !Grading.reaches(scorePercent, Grading.PASS_THRESHOLD)) return false
    if (await isSubscribed(studentId)) return false

    const preference = await db().selectFrom("push_preferences").where("user_id", "=", studentId).selectAll().executeTakeFirst()
    if (!preference) return true
    const { turned_off_at, invitation_postponed_until } = preference
    return turned_off_at === null && (invitation_postponed_until === null || invitation_postponed_until <= now)
  }

  /** « hidden » : jamais touché « Oui » (ni abonnement, ni coupé), ou coque Android. Le navigateur précise l'appareil. */
  async profileState({ studentId, shell = false }: { studentId: number; shell?: boolean }): Promise<PushProfileState> {
    if (shell) return "hidden"
    const turnedOff = await db()
      .selectFrom("push_preferences")
      .where("user_id", "=", studentId)
      .where("turned_off_at", "is not", null)
      .select("id")
      .executeTakeFirst()
    if (turnedOff) return "off"
    return (await isSubscribed(studentId)) ? "on" : "hidden"
  }
}
