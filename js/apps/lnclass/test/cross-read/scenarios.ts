import { readFileSync } from "node:fs"
import { db } from "@lnclass/db"
import { Event } from "@lnclass/domain/analytics/entities/event"
import { ImportError } from "@lnclass/domain/catalog/entities/import-error"
import { ImportFileReport } from "@lnclass/domain/catalog/entities/import-file-report"
import { PrivateStudyRoomPolicy } from "@lnclass/domain/classroom/policies/private-study-room-policy"
import { Generation } from "@lnclass/domain/crm/entities/generation"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { SecretDigest } from "@lnclass/domain/identity/entities/secret-digest"
import { User } from "@lnclass/domain/identity/entities/user"
import { JoinRequest } from "@lnclass/domain/school/entities/join-request"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import type { Result } from "@lnclass/domain/shared/result"
import { secondFactorRepository } from "#server/api/identity/second-factor-repository.ts"
import { RollupDailyActives } from "#server/infrastructure/analytics/queries/rollup-daily-actives.ts"
import { RollupDailyCounts } from "#server/infrastructure/analytics/queries/rollup-daily-counts.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { EssentialReadRepository } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import { KnowledgeGapRepository } from "#server/infrastructure/assessment/repositories/knowledge-gap-repository.ts"
import { OfflinePackDeliveryRepository } from "#server/infrastructure/assessment/repositories/offline-pack-delivery-repository.ts"
import { QuestionImageStore } from "#server/infrastructure/assessment/repositories/question-image-store.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { RevisionCampaignContactRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-contact-repository.ts"
import { PrivateStudyRoomRepository } from "#server/infrastructure/classroom/repositories/private-study-room-repository.ts"
import { StudyRoomActivityRepository } from "#server/infrastructure/classroom/repositories/study-room-activity-repository.ts"
import { StudyRoomClosingRepository } from "#server/infrastructure/classroom/repositories/study-room-closing-repository.ts"
import { StudyRoomSubjectRepository } from "#server/infrastructure/classroom/repositories/study-room-subject-repository.ts"
import { PushDeliveryRepository } from "#server/infrastructure/communication/repositories/push-delivery-repository.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { Collector } from "#server/infrastructure/health/collector.ts"
import { SampleStore } from "#server/infrastructure/health/sample-store.ts"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { JoinRequestRepository } from "#server/infrastructure/school/repositories/join-request-repository.ts"

/** Une valeur que Node connaît en clair et que Rails doit relire à l'identique. */
export type Expected = { table: string; id: number; column: string; value: string }

const PHOTO = new URL("../../../../../test/fixtures/files/photos/photo.png", import.meta.url)

const first = async (table: "essentials" | "exercises" | "revision_campaigns"): Promise<number> =>
  (await db().selectFrom(table).select("id").orderBy("id").limit(1).executeTakeFirstOrThrow()).id
const firstUser = (role: "student" | "teacher" | "team") =>
  db().selectFrom("users").select("id").where("role", "=", role).orderBy("id").limit(1).executeTakeFirstOrThrow()

/** Un refus du dépôt n'écrit rien : le scénario ne prouverait rien. */
const accepted = <T>(result: Result<T>): T => {
  if (result.ok) return result.value
  throw new Error(`refusé : ${result.code}`)
}

/** Les écritures qu'aucune requête du comparateur n'atteint, par le code même de l'app, sur la graine (tools/compare/seed). */
export const SCENARIOS: Readonly<Record<string, () => Promise<Expected[] | undefined>>> = {
  "fiche lue": async () => {
    await new EssentialReadRepository().record({
      studentId: (await firstUser("student")).id,
      essentialId: await first("essentials"),
      at: new Date(),
    })
  },

  "exercice emporté hors connexion": async () => {
    await new OfflinePackDeliveryRepository().record({
      studentId: (await firstUser("student")).id,
      exerciseId: await first("exercises"),
      at: new Date(),
    })
  },

  "notification envoyée": async () => {
    await new PushDeliveryRepository().record({
      userId: (await firstUser("student")).id,
      motive: "announcement",
      objectKey: "relecture",
      status: "delivered",
      at: new Date(),
    })
  },

  "numéro laissé pour la fiche": async () => {
    await new RevisionCampaignContactRepository().add({ campaignId: await first("revision_campaigns"), phone: "0100000099" })
  },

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

  // La seule insertion d'un secret chiffré : un compte d'équipe qui n'a pas encore de double facteur.
  "double facteur commencé": async () => {
    const user = await db()
      .selectFrom("users")
      .select("id")
      .where("role", "=", "team")
      .where("id", "not in", db().selectFrom("totp_credentials").select("user_id"))
      .orderBy("id")
      .limit(1)
      .executeTakeFirstOrThrow()
    const { secret } = await secondFactorRepository().beginEnrollment({ userId: user.id, label: "relecture" })
    const { id } = await db().selectFrom("totp_credentials").select("id").where("user_id", "=", user.id).executeTakeFirstOrThrow()
    return [{ table: "totp_credentials", id, column: "secret", value: secret }]
  },

  "double facteur confirmé": async () => {
    const codes = ["abcd-efgh", "ijkm-npqr"].map((code) => SecretDigest.hmac(code, { key: "relecture" }))
    await secondFactorRepository().confirm({ userId: (await firstUser("team")).id, backupCodeDigests: codes, at: new Date() })
  },

  "image de question": async () => {
    await new QuestionImageStore().store({ data: readFileSync(PHOTO), contentType: "image/png", width: 1, height: 1 })
  },

  "lacune ouverte, aggravée, comblée": async () => {
    const gaps = new KnowledgeGapRepository()
    const session = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .select(["exercise_sessions.id", "exercise_sessions.student_id", "exercises.essential_id"])
      .where("exercises.essential_id", "is not", null)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom("knowledge_gaps")
              .select("knowledge_gaps.id")
              .whereRef("knowledge_gaps.student_id", "=", "exercise_sessions.student_id")
              .whereRef("knowledge_gaps.essential_id", "=", "exercises.essential_id"),
          ),
        ),
      )
      .orderBy("exercise_sessions.id")
      .limit(1)
      .executeTakeFirstOrThrow()
    if (session.essential_id === null) throw new Error("exercice sans notion")
    const { id } = await gaps.open({
      studentId: session.student_id,
      essentialId: session.essential_id,
      sourceSessionId: session.id,
      at: new Date(),
    })
    await gaps.increment({ id })
    await gaps.resolve({ id, status: "self_corrected", sessionId: session.id, at: new Date() })
  },

  "demande de rattachement": async () => {
    const teacher = await db()
      .selectFrom("users")
      .select("id")
      .where("role", "=", "teacher")
      .where("id", "not in", db().selectFrom("teacher_schools").select("teacher_id"))
      .where("id", "not in", db().selectFrom("school_join_requests").select("teacher_id"))
      .orderBy("id")
      .limit(1)
      .executeTakeFirstOrThrow()
    const school = await db().selectFrom("schools").select("id").orderBy("id").limit(1).executeTakeFirstOrThrow()
    accepted(
      await new JoinRequestRepository().create({
        teacherId: teacher.id,
        schoolId: school.id,
        at: new Date(),
        maxPending: JoinRequest.MAX_PENDING_PER_SCHOOL,
      }),
    )
  },

  // Une échéance aux millisecondes, comme celle que calcule le use case.
  "invitation en salle privée": async () => {
    const room = await db()
      .selectFrom("private_study_rooms")
      .select(["public_id", "owner_id"])
      .orderBy("id")
      .limit(1)
      .executeTakeFirstOrThrow()
    accepted(
      await new PrivateStudyRoomRepository().issue({
        actor: new Actor({ userId: room.owner_id, role: "student" }),
        roomId: room.public_id,
        role: "teacher",
        guestName: "Mme Relecture",
        expiresAt: new Date("2026-12-23T10:30:00.123Z"),
        policy: PrivateStudyRoomPolicy.manage,
      }),
    )
  },

  "élève entré en séance": async () => {
    const now = new Date()
    const session = await db()
      .selectFrom("study_room_sessions")
      .select("id")
      .where("ends_at", ">", now)
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirstOrThrow()
    const student = await db()
      .selectFrom("users")
      .select("id")
      .where("role", "=", "student")
      .where(
        "id",
        "not in",
        db().selectFrom("study_room_participations").select("student_id").where("study_room_session_id", "=", session.id),
      )
      .orderBy("id")
      .limit(1)
      .executeTakeFirstOrThrow()
    accepted(await new StudyRoomActivityRepository().join({ sessionId: session.id, studentId: student.id }))
  },

  "séance close, copies figées": async () => {
    const copy = await db()
      .selectFrom("study_room_copies")
      .select("study_room_session_id")
      .where("frozen_at", "is", null)
      .orderBy("id")
      .limit(1)
      .executeTakeFirstOrThrow()
    await new StudyRoomClosingRepository().close({ sessionId: copy.study_room_session_id, at: new Date() })
  },

  // Les motifs d'un refus (jsonb) : ceux du rapport, avec leurs paramètres, et celui du fichier.
  "import refusé, avec ses motifs": async () => {
    const reports = new ImportReportRepository()
    const at = new Date()
    const importedById = (await firstUser("team")).id
    const { id } = accepted(await reports.create({ kind: "course_tree", checksumSha256: "c".repeat(64), importedById, at }))
    const file = "leçon « refusée ».json"
    const reason = new ImportError({ path: "$.courses[0].exercises", code: "lesson_exercise_count", params: { count: 3 }, file })
    const errors = [reason, new ImportError({ path: "$", code: "not_enqueued" })]
    const files = [new ImportFileReport({ name: file, byteSize: 12, status: "rejected", reason })]
    const counts = { totalCount: 1, importedCount: 0, skippedCount: 0, errorCount: 2 }
    if (!(await reports.claim({ id, at }))) throw new Error("rapport déjà pris")
    if (!(await reports.finish({ id, status: "rejected", counts, details: {}, errors, at, files }))) throw new Error("rapport déjà fini")
  },

  // Le modèle de langage n'est jamais appelé ici : son texte est fictif, l'écriture est celle de l'app.
  "génération terminée": async () => {
    const generations = new GenerationRepository()
    const school = await db().selectFrom("schools").select("id").orderBy("id").limit(1).executeTakeFirstOrThrow()
    const pending = accepted(
      await generations.createPending({
        generation: new Generation({
          publicId: null,
          schoolId: school.id,
          kind: "briefing",
          status: "pending",
          requestedById: (await firstUser("team")).id,
          followUpId: null,
          inputFingerprint: "relecture",
          content: null,
          errorCode: null,
          model: null,
          inputTokens: null,
          outputTokens: null,
          durationMs: null,
        }),
      }),
    )
    if (pending.publicId === null) throw new Error("génération sans identifiant")
    const content = "Établissement relu : l'élève a « compris ».\nDeuxième ligne."
    const done = { publicId: pending.publicId, content, model: "modele-fictif", inputTokens: 12, outputTokens: 34, durationMs: 56 }
    accepted(await generations.complete(done))
    const { id } = await db().selectFrom("crm_generations").select("id").where("public_id", "=", pending.publicId).executeTakeFirstOrThrow()
    return [{ table: "crm_generations", id, column: "content", value: content }]
  },

  // Les faits cumulés naissent du journal : un élève sans fait, et un enseignant qui vient de s'inscrire (les autres en ont tous un).
  "premiers faits d'un élève et d'un enseignant": async () => {
    const student = await db()
      .selectFrom("users")
      .select("id")
      .where("role", "=", "student")
      .where("id", "not in", db().selectFrom("analytics_student_facts").select("user_id"))
      .orderBy("id")
      .limit(1)
      .executeTakeFirstOrThrow()
    const teacher = accepted(
      await new RegistrationRepository().createTeacher({
        user: new User({ lastName: "Relecture", firstName: "Awa", contact: "0100000098", gender: "female", role: "teacher" }),
        pin: "482615",
        joinedVia: "standard",
      }),
    )
    const day = "2026-12-15"
    for (const [userId, role] of [
      [student.id, "student"],
      [teacher.id, "teacher"],
    ] as const) {
      const signup = { name: "signup_completed", userId, role, occurredAt: startOfDay(day), dedupKey: `relecture:${userId}` } as const
      await new EventLogRepository().record({ event: new Event({ ...signup, properties: { source: "relecture" } }) })
      await activeDay({ id: userId, role }, "2026-12-16")
    }
    await new RollupDailyCounts().call({ day })
    await new RollupDailyActives().call({ day })
  },

  // Le serveur les écrit à la minute : sans ce scénario, les relire dépendrait du moment où tombe son écriture.
  "mesures de santé": async () => {
    const collector = new Collector({ store: new SampleStore() })
    for (const ms of [80, 150, 250, 400, 600, 800, 1200, 1800, 2500, 5000, 12_000])
      collector.recordRequest({ key: "relecture#show", ms, failed: ms === 80 })
    await collector.flush()
  },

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
  const event = new Event({ name: "active_day", userId: id, role, occurredAt: startOfDay(day), dedupKey: `relecture:${id}:${day}` })
  await new EventLogRepository().record({ event })
  await new RollupDailyCounts().call({ day })
  await new RollupDailyActives().call({ day })
}
