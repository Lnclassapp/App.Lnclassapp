import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { MiddlewareHandler } from "hono"
import type { StudyRoomHeader } from "#contracts/classroom/study-rooms.ts"
import { secondFactorPath } from "#server/http/authentication.ts"
import type { AppContext, AppEnv } from "#server/http/env.ts"
import { SIGN_IN_PATH } from "#server/http/paths.ts"
import { markSecret } from "#server/http/protection.ts"
import { notFound, redirectTo } from "#server/http/responses.ts"
import { type StudyRoomAccess, StudyRoomAccessQuery } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import { StudyRoomPreviewsQuery } from "#server/infrastructure/classroom/queries/study-room-previews-query.ts"

/** Le début de l'adresse d'une salle ; les séances, les messages et les copies le prolongent. */
export const STUDY_ROOM = "/api/salle-de-revision/:kind{classe|privees|invite}/:room_public_id"
/** L'accès d'un enseignant invité, sans compte : le public_id de son invitation activée. */
export const GUEST_COOKIE = "study_room_guest"
/** Le code d'un élève parti se connecter ; la connexion le ramène à « Rejoindre une salle ». */
export const PENDING_COOKIE = "pending_study_room_invitation"

/** Réponse jamais gardée ni indexée. */
export function hideStudyRoom(c: AppContext): void {
  markSecret(c)
  c.header("X-Robots-Tag", "noindex, nofollow")
}
export const hidden: MiddlewareHandler<AppEnv> = async (c, next) => {
  hideStudyRoom(c)
  await next()
}

/** Une salle désignée par son genre et son public_id, pour qui y a droit ; sinon null. */
export function studyRoomAccess(c: AppContext, room: { kind: string; publicId: string }): Promise<StudyRoomAccess | null> {
  const guestKey = c.var.cookies.encrypted(GUEST_COOKIE)
  return new StudyRoomAccessQuery().call({
    ...room,
    actor: c.var.actor,
    guestKey: typeof guestKey === "string" ? guestKey : null,
    at: new Date(),
  })
}

/**
 * StudyRoomActivityController : `router.get(`${STUDY_ROOM}/recre`, open(), secret(), inStudyRoom(async (c, access) => …))`.
 * Un visiteur n'entre que par « invite » et son cookie ; ailleurs, il va se connecter.
 */
export const inStudyRoom =
  (action: (c: AppContext, access: StudyRoomAccess) => Response | Promise<Response>) =>
  async (c: AppContext): Promise<Response> => {
    hideStudyRoom(c)
    const kind = c.req.param("kind") ?? ""
    const { session, actor } = c.var
    if (kind !== "invite") {
      if (!session) return c.json({ redirect: SIGN_IN_PATH }, 401)
      if (!actor) return redirectTo(c, secondFactorPath(session))
    }
    const access = await studyRoomAccess(c, { kind, publicId: c.req.param("room_public_id") ?? "" })
    return access ? action(c, access) : notFound(c)
  }

/**
 * La clé du brouillon qu'une page de Rails a laissé sur l'appareil. Elle porte le numéro du compte connecté, et de lui seul, comme la
 * page de Rails : l'écran ne lit que cette clé, jamais celles des autres comptes d'un téléphone partagé.
 */
export const railsDraftKey = (session: { public_id: string }, actor: Actor): string =>
  `lnclass:study-room:${session.public_id}:${actor.userId}`

/** Le modèle de `Room` (study-rooms/room.tsx). */
export const roomHeader = async (access: StudyRoomAccess): Promise<StudyRoomHeader> => ({
  kind: access.kind,
  publicId: access.room.public_id,
  name: access.room.name,
  members: await new StudyRoomPreviewsQuery().memberCount(access),
})
