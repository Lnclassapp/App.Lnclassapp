import { databaseTransaction } from "@lnclass/db"
import { MessageInput } from "@lnclass/domain/communication/dtos/message-input"
import type { Message } from "@lnclass/domain/communication/entities/message"
import { ManageOwnPolicy } from "@lnclass/domain/communication/policies/manage-own-policy"
import { PublishPolicy } from "@lnclass/domain/communication/policies/publish-policy"
import { CreateMessage } from "@lnclass/domain/communication/use-cases/create-message"
import type { Saved } from "@lnclass/domain/communication/use-cases/create-message/writing"
import { UpdateMessage } from "@lnclass/domain/communication/use-cases/update-message"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { MiddlewareHandler } from "hono"
import { HTTPException } from "hono/http-exception"
import {
  AnnouncementBody,
  type AnnouncementFormModel,
  type AuthoredMessage,
  type AuthoredMessagesModel,
  AuthoredMessagesParams,
  type EditAnnouncementModel,
  type NewAnnouncementModel,
  NewAnnouncementParams,
} from "#contracts/communication/authored-messages.ts"
import { toSentence } from "#i18n/format.ts"
import { l, t } from "#i18n/server.ts"
import { config } from "#server/config.ts"
import { mediaType, readJson, readMultipart, readQuery, type Upload } from "#server/http/body.ts"
import type { AppContext, AppEnv, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { PushPass } from "#server/infrastructure/communication/gateways/push-pass.ts"
import {
  AuthoredMessagesQuery,
  type AuthoredMessagesQueryRow,
} from "#server/infrastructure/communication/queries/authored-messages-query.ts"
import { AttachmentStore } from "#server/infrastructure/communication/repositories/attachment-store.ts"
import { IllustrationRepository } from "#server/infrastructure/communication/repositories/illustration-repository.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { enqueue } from "#server/jobs/runner.ts"

const MINE = "/announcements/mine"
const writers = roles("teacher", "school_admin", "team")

/** Pilote : l'enseignant ne rédige pas d'annonce tant que le drapeau est éteint ; « Reçues » reste ouverte. */
const openToTeachers: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.var.actor?.isTeacher && !config().pilotFlags.teacherAnnouncementsEnabled) return redirectTo(c, "/announcements")
  return next()
}

const writing = () => ({
  messages: new MessageRepository(),
  attachments: new AttachmentStore(),
  schools: new SchoolRepository(),
  classrooms: new ClassroomRepository(),
  teachings: new TeachingRepository(),
  auditLog: new AuditLogRepository(),
  illustrations: new IllustrationRepository(),
  transaction: databaseTransaction,
  clock: systemClock,
  pushPass: new PushPass({ enqueue: () => enqueue("communication/deliver_push_notifications"), errorReporter }),
  eventLog: new EventLogRepository(),
})

export default (router: Router): void => {
  router.get("/api/announcements/mine", writers, openToTeachers, async (c) => {
    const { actor } = c.var
    const { page } = readQuery(c, AuthoredMessagesParams)
    const mine = await new AuthoredMessagesQuery().page({
      authorId: actor.userId,
      page: page ?? null,
      now: systemClock.now(),
      schoolId: teacherSchoolId(actor),
    })
    return c.json({ rows: mine.rows.map(authoredMessage), page: mine.page, pages: mine.pages } satisfies AuthoredMessagesModel)
  })

  router.get("/api/announcements/new", writers, openToTeachers, async (c) => {
    // L'équipe venue de la fiche d'un établissement le vise d'abord.
    const { school } = readQuery(c, NewAnnouncementParams)
    const form = MessageInput.blank({ schoolPublicId: isBlank(school ?? "") ? null : (school ?? null) })
    return c.json((await formModel(c.var.actor, form, null)) satisfies NewAnnouncementModel)
  })

  router.post("/api/announcements", writers, openToTeachers, async (c) => {
    const { actor } = c.var
    const dto = await formInput(c, actor)
    const result = await new CreateMessage({ ...writing(), policy: new PublishPolicy() }).call({ actor, dto })
    return sendResult(c, result, (value) => saved(c, value), { input: dto })
  })

  // Le formulaire n'existe que pour l'auteur (404 pour tout autre), et pas pour une annonce figée.
  router.get("/api/announcements/:public_id/edit", writers, openToTeachers, async (c) => {
    const { actor } = c.var
    const message = await new MessageRepository().findByPublicId({ publicId: c.req.param("public_id") })
    const owned = new ManageOwnPolicy().call({ actor, message })
    if (!owned.ok && owned.code === "conflict") return frozen(c)
    return sendResult(c, owned, async () => {
      if (message === null) throw new Error("annonce acceptée sans être trouvée")
      const { image, audio, ...targets } = await new AuthoredMessagesQuery().edited(message)
      return {
        ...(await formModel(actor, MessageInput.for(message, targets), message)),
        announcement: { publicId: c.req.param("public_id"), published: message.status === "published", image, audio },
      } satisfies EditAnnouncementModel
    })
  })

  router.on(["PATCH", "PUT"], "/api/announcements/:public_id", writers, openToTeachers, async (c) => {
    const { actor } = c.var
    const dto = await formInput(c, actor)
    const update = new UpdateMessage({ ...writing(), policy: new ManageOwnPolicy(), publishPolicy: new PublishPolicy() })
    const result = await update.call({ actor, publicId: c.req.param("public_id"), dto })
    if (!result.ok && result.code === "conflict") return frozen(c)
    return sendResult(c, result, (value) => saved(c, value), { input: dto })
  })
}

/** L'enseignant ne voit que les annonces de son établissement courant ; les autres rôles, toutes (ADR-0094). */
const teacherSchoolId = (actor: Actor): number | null => (actor.isTeacher ? actor.schoolId : null)

/** Une annonce archivée ou retirée ne se modifie plus : retour à « Mes annonces », avec la raison. */
const frozen = (c: AppContext): Response => redirectTo(c, MINE, { alert: t("communication.authored_messages.frozen") })

function authoredMessage(row: AuthoredMessagesQueryRow): AuthoredMessage {
  const { illustration } = row
  const drawing =
    illustration === null || typeof illustration === "string"
      ? illustration
      : { viewBox: illustration.viewBox, shapes: illustration.shapes }
  return {
    publicId: row.publicId,
    title: row.title,
    illustration: row.image ? null : drawing,
    status: row.status,
    audience: row.audience,
    schoolName: row.schoolName,
    classroomNames: row.classroomNames,
    at: row.at?.toISOString() ?? null,
    lastDay: row.lastDay,
    theme: row.theme,
    pushRequested: row.pushRequested,
    manageable: row.isManageable,
  }
}

/** message : l'annonce modifiée, null pour une nouvelle. */
async function formModel(actor: Actor, form: MessageInput, message: Message | null): Promise<AnnouncementFormModel> {
  const query = new AuthoredMessagesQuery()
  const school = await query.school(actor.isTeam ? { publicId: form.schoolPublicId } : { id: actor.schoolId })
  // Modifier une annonce déjà publiée n'est pas une parution : rien ne partira.
  const departing =
    message?.status === "published"
      ? []
      : await query.departing({ authorId: actor.userId, now: systemClock.now(), schoolId: teacherSchoolId(actor) })
  return {
    values: {
      title: form.title,
      body: form.body,
      scope: form.scope,
      school_public_id: form.schoolPublicId,
      audience: form.audience,
      classroom_public_ids: form.classroomPublicIds,
      theme: form.theme,
      illustration: form.illustration,
      published_at: form.publishedAt,
      push_requested: form.isPushRequested,
    },
    schoolName: school?.name ?? null,
    classrooms: actor.isTeacher ? await query.classroomChoices({ teacherId: actor.userId, schoolId: actor.schoolId }) : [],
    drawings: (await offeredIllustrations(message)).map(({ publicId, name, viewBox, shapes }) => {
      if (publicId === null) throw new Error("dessin enregistré sans public_id")
      return { publicId, name, viewBox, shapes }
    }),
    departing: departing.map(({ title }) => title),
  }
}

/**
 * Les dessins de l'équipe offerts, le plus ancien d'abord. Une annonce garde le sien jusqu'à sa fin, même retiré depuis : son
 * formulaire le propose encore, en dernier ; une nouvelle annonce ne le voit pas.
 */
async function offeredIllustrations(message: Message | null) {
  const illustrations = new IllustrationRepository()
  const offered = await illustrations.available()
  const carried = message?.illustrationId ?? null
  if (carried === null || offered.some(({ id }) => id === carried)) return offered
  return [...offered, ...(await illustrations.findAllByIds({ ids: [carried] })).values()]
}

const uploaded = (file: Upload | null) => file && { size: file.bytes.length, read: () => file.bytes }

/** Aucune date de fin, elle est calculée. La case « Prévenir les élèves » n'est lue que pour l'équipe ; un texte à la place d'un fichier vaut aucun fichier. */
async function formInput(c: AppContext, actor: Actor): Promise<MessageInput> {
  const form = mediaType(c) === "multipart/form-data" ? await readMultipart(c) : null
  const ids = form?.values("classroom_public_ids[]") ?? []
  const body = form
    ? AnnouncementBody.parse({ ...form.fields, ...(ids.length > 0 && { classroom_public_ids: ids }) })
    : await readJson(c, AnnouncementBody)
  const { commit, push_requested, ...sent } = body
  // params.expect : aucun champ d'annonce, la requête est mal formée.
  if (Object.keys(sent).length === 0 && !(actor.isTeam && push_requested !== undefined)) throw new HTTPException(400)
  return new MessageInput({
    title: sent.title ?? null,
    body: sent.body ?? null,
    scope: sent.scope ?? null,
    schoolPublicId: sent.school_public_id ?? null,
    audience: sent.audience ?? null,
    theme: sent.theme ?? null,
    illustration: sent.illustration ?? null,
    removeImage: sent.remove_image ?? null,
    removeAudio: sent.remove_audio ?? null,
    publishedAt: sent.published_at ?? null,
    classroomPublicIds: sent.classroom_public_ids ?? null,
    pushRequested: (actor.isTeam && push_requested) || null,
    image: uploaded(form?.file("image") ?? null),
    audio: uploaded(form?.file("audio") ?? null),
    commit: commit ?? null,
  })
}

const saved = (c: AppContext, { message, archived }: Saved): Response =>
  redirectTo(c, MINE, { notice: [savedNotice(message), archivedNotice(archived)].filter((part) => part !== null).join(" ") })

/** « Annonce modifiée. » pour une annonce déjà publiée, sinon selon ce qu'elle est devenue. */
function savedNotice({ editedAt, status, publishedAt }: Message): string {
  if (editedAt !== null) return t("communication.authored_messages.saved.edited")
  if (status !== "scheduled" || publishedAt === null) return t(`communication.authored_messages.saved.${status}`)
  const format = `communication.authored_messages.formats.${publishedAt.getUTCDate() === 1 ? "first_day" : "day"}`
  const time = l(publishedAt, t("communication.authored_messages.formats.time"))
  const date = t("communication.authored_messages.formats.day_and_time", { day: l(publishedAt, t(format)), time })
  return t("communication.authored_messages.saved.scheduled", { date })
}

/** « « A » et « B » sont archivées. » ; rien sans archivage. */
function archivedNotice(archived: readonly Message[]): string | null {
  if (archived.length === 0) return null
  const titles = toSentence(archived.map(({ title }) => t("communication.authored_messages.saved.quoted", { title })))
  return t("communication.authored_messages.saved.archived", { count: archived.length, titles })
}
