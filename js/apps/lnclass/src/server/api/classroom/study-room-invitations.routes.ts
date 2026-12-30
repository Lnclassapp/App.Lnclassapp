import { RecordBehaviorPolicy } from "@lnclass/domain/analytics/policies/record-behavior-policy"
import { RecordBehavior } from "@lnclass/domain/analytics/use-cases/record-behavior"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank, strip } from "@lnclass/domain/shared/natural-key"
import type { MiddlewareHandler } from "hono"
import { type GuestStudyRoomModel, InvitationCode, type InvitationPreviewModel } from "#contracts/classroom/study-room-invitations.ts"
import { t } from "#i18n/server.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { AppContext, AppEnv, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { SIGN_IN_PATH } from "#server/http/paths.ts"
import { secret } from "#server/http/protection.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { StudyRoomScreensQuery } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import {
  type PrivateStudyRoomInvitation,
  PrivateStudyRoomRepository,
} from "#server/infrastructure/classroom/repositories/private-study-room-repository.ts"
import { GUEST_COOKIE, hidden, PENDING_COOKIE, studyRoomAccess } from "./study-room-activity.ts"

const PENDING_MS = 15 * MINUTE_MS

/** L'adresse porte le code : elle ne part vers aucun autre site. */
const unreferred: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.header("Referrer-Policy", "no-referrer")
  await hidden(c, next)
}
/** Un seul compteur pour lire et envoyer un code. */
const limited = rateLimit({ to: 20, withinMs: MINUTE_MS, scope: "classroom/study_room_invitations" })

const normalize = (code: string): string => strip(code).toLowerCase()
const pendingCode = (c: AppContext): string => {
  const code = c.var.actor?.isStudent ? c.var.cookies.encrypted(PENDING_COOKIE) : null
  return typeof code === "string" ? code : ""
}

/** Lien inconnu, révoqué, expiré ou déjà servi : la même réponse, dont l'écran fait sa page. */
const unavailable = (c: AppContext): Response =>
  c.json({ errors: { base: [t("classroom.study_room_invitations.unavailable.title")] } }, 404)

/** Un élève qui entre dans la salle d'un autre ; ni le propriétaire qui rouvre son lien, ni l'enseignant invité. */
async function recordJoin(actor: Actor | null, { role, room }: PrivateStudyRoomInvitation): Promise<void> {
  if (!actor?.isStudent || role === "teacher" || actor.userId === room.ownerId) return
  const size = (await new StudyRoomScreensQuery().members(room.id)).length + 1
  const behavior = new RecordBehavior({ eventLog: new EventLogRepository(), policy: new RecordBehaviorPolicy(), clock: systemClock })
  await behavior.studyRoomJoined({ actor, roomId: room.id, kind: "private", size })
}

function enterRoom(c: AppContext, { role, publicId, expiresAt, room }: PrivateStudyRoomInvitation): Response {
  if (role !== "teacher") return redirectTo(c, `/salle-de-revision/privees/${room.publicId}`)
  const path = `/salle-de-revision/invite/${room.publicId}`
  // L'écran lit la salle par son API : le cookie, limité à cette salle, vaut pour les deux adresses.
  for (const scope of [path, `/api${path}`]) c.var.cookies.setEncrypted(GUEST_COOKIE, publicId, { path: scope, expires: expiresAt })
  return redirectTo(c, path)
}

export default (router: Router): void => {
  router.get("/api/salle-de-revision/rejoindre", open(), limited, secret(), unreferred, async (c) => {
    const typed = normalize(readQuery(c, InvitationCode).code)
    const code = isBlank(typed) ? pendingCode(c) : typed
    if (isBlank(code)) return c.json<InvitationPreviewModel>({ code: null, guest: false })
    const invitation = await new PrivateStudyRoomRepository().invitationFor({ code, at: new Date() })
    if (!invitation || invitation.activatedAt) return unavailable(c)
    return c.json<InvitationPreviewModel>({ code, guest: invitation.role === "teacher" })
  })

  router.post("/api/salle-de-revision/rejoindre", open(), limited, secret(), unreferred, async (c) => {
    const { actor, session, cookies } = c.var
    const code = normalize((await readJson(c, InvitationCode)).code)
    if (actor?.isStudent) cookies.delete(PENDING_COOKIE)
    const repository = new PrivateStudyRoomRepository()
    const invitation = await repository.invitationFor({ code, at: new Date() })
    if (!invitation) return unavailable(c)
    if (invitation.role !== "teacher" && !session) {
      cookies.setEncrypted(PENDING_COOKIE, code, { expires: new Date(Date.now() + PENDING_MS) })
      return redirectTo(c, SIGN_IN_PATH)
    }

    const result = await repository.redeem({ code, actor, at: new Date() })
    if (!result.ok && result.code === "not_found") return unavailable(c)
    return sendResult(c, result, async (joined) => {
      await recordJoin(actor, joined)
      return enterRoom(c, joined)
    })
  })

  router.get("/api/salle-de-revision/invite/:public_id", open(), secret(), unreferred, async (c) => {
    const access = await studyRoomAccess(c, { kind: "invite", publicId: c.req.param("public_id") })
    if (!access?.guest) return unavailable(c)
    const { room, guest } = access
    return c.json<GuestStudyRoomModel>({ publicId: room.public_id, name: room.name, guestName: guest.guest_name ?? "" })
  })
}
