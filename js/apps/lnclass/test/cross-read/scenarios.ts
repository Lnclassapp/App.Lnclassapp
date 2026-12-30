import { readFileSync } from "node:fs"
import { db } from "@lnclass/db"
import { Event } from "@lnclass/domain/analytics/entities/event"
import { SecretDigest } from "@lnclass/domain/identity/entities/secret-digest"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { secondFactorRepository } from "#server/api/identity/second-factor-repository.ts"
import { RollupDailyActives } from "#server/infrastructure/analytics/queries/rollup-daily-actives.ts"
import { RollupDailyCounts } from "#server/infrastructure/analytics/queries/rollup-daily-counts.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { EssentialReadRepository } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import { OfflinePackDeliveryRepository } from "#server/infrastructure/assessment/repositories/offline-pack-delivery-repository.ts"
import { QuestionImageStore } from "#server/infrastructure/assessment/repositories/question-image-store.ts"
import { RevisionCampaignContactRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-contact-repository.ts"
import { StudyRoomSubjectRepository } from "#server/infrastructure/classroom/repositories/study-room-subject-repository.ts"
import { PushDeliveryRepository } from "#server/infrastructure/communication/repositories/push-delivery-repository.ts"

const PHOTO = new URL("../../../../../test/fixtures/files/photos/photo.png", import.meta.url)

const first = async (table: "essentials" | "exercises" | "revision_campaigns"): Promise<number> =>
  (await db().selectFrom(table).select("id").orderBy("id").limit(1).executeTakeFirstOrThrow()).id
const firstUser = (role: "student" | "teacher" | "team") =>
  db().selectFrom("users").select("id").where("role", "=", role).orderBy("id").limit(1).executeTakeFirstOrThrow()

/** Les écritures qu'aucune requête du comparateur n'atteint, par le code même de l'app, sur la graine (tools/compare/seed). */
export const SCENARIOS: Readonly<Record<string, () => Promise<unknown>>> = {
  "fiche lue": async () =>
    new EssentialReadRepository().record({
      studentId: (await firstUser("student")).id,
      essentialId: await first("essentials"),
      at: new Date(),
    }),

  "exercice emporté hors connexion": async () =>
    new OfflinePackDeliveryRepository().record({
      studentId: (await firstUser("student")).id,
      exerciseId: await first("exercises"),
      at: new Date(),
    }),

  "notification envoyée": async () =>
    new PushDeliveryRepository().record({
      userId: (await firstUser("student")).id,
      motive: "announcement",
      objectKey: "relecture",
      status: "delivered",
      at: new Date(),
    }),

  "numéro laissé pour la fiche": async () =>
    new RevisionCampaignContactRepository().add({ campaignId: await first("revision_campaigns"), phone: "0100000099" }),

  "sujet de séance figé": async () => {
    const session = await db()
      .selectFrom("study_room_sessions")
      .leftJoin("study_room_subjects", "study_room_subjects.study_room_session_id", "study_room_sessions.id")
      .select("study_room_sessions.id")
      .where("study_room_subjects.id", "is", null)
      .where("study_room_sessions.course_id", "is not", null)
      .limit(1)
      .executeTakeFirstOrThrow()
    await new StudyRoomSubjectRepository().freeze({ sessionId: session.id, at: new Date() })
  },

  "double facteur confirmé": async () => {
    const codes = ["abcd-efgh", "ijkm-npqr"].map((code) => SecretDigest.hmac(code, { key: "relecture" }))
    await secondFactorRepository().confirm({ userId: (await firstUser("team")).id, backupCodeDigests: codes, at: new Date() })
  },

  "image de question": () => new QuestionImageStore().store({ data: readFileSync(PHOTO), contentType: "image/png", width: 1, height: 1 }),

  // Un jour actif de plus change les faits cumulés, que la graine a déjà tous.
  "cumuls d'activité": async () => {
    const teacher = await db()
      .selectFrom("analytics_teacher_facts")
      .select(["user_id", "signed_up_on"])
      .orderBy("id")
      .limit(1)
      .executeTakeFirstOrThrow()
    await activeDay({ id: (await firstUser("student")).id, role: "student" }, "2026-12-14")
    await activeDay({ id: teacher.user_id, role: "teacher" }, addDays(teacher.signed_up_on, 2))
  },
}

async function activeDay({ id, role }: { id: number; role: "student" | "teacher" }, day: CalendarDate) {
  const event = new Event({ name: "active_day", userId: id, role, occurredAt: startOfDay(day), dedupKey: `relecture:${id}` })
  await new EventLogRepository().record({ event })
  await new RollupDailyCounts().call({ day })
  await new RollupDailyActives().call({ day })
}
