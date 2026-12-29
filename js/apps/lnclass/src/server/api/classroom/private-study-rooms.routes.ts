import { PrivateStudyRoomPolicy } from "@lnclass/domain/classroom/policies/private-study-room-policy"
import { CreatePrivateStudyRoom } from "@lnclass/domain/classroom/use-cases/create-private-study-room"
import { IssuePrivateStudyRoomInvitation } from "@lnclass/domain/classroom/use-cases/issue-private-study-room-invitation"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import { squish } from "@lnclass/domain/shared/natural-key"
import {
  type IssuedInvitationModel,
  IssueInvitationBody,
  PrivateRoomBody,
  type PrivateStudyRoomModel,
  RoomMemberBody,
} from "#contracts/classroom/private-study-rooms.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import { baseUrl } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { PrivateStudyRoomsQuery } from "#server/infrastructure/classroom/queries/private-study-rooms-query.ts"
import { StudyRoomPilotQuery } from "#server/infrastructure/classroom/queries/study-room-pilot-query.ts"
import { StudyRoomScreensQuery } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { PrivateStudyRoomRepository } from "#server/infrastructure/classroom/repositories/private-study-room-repository.ts"
import { hidden } from "./study-room-activity.ts"

const ROOMS = "/api/salle-de-revision/privees"
const roomPath = (publicId: string): string => `/salle-de-revision/privees/${publicId}`
const fullName = (user: { first_name: string; last_name: string }): string => `${user.first_name} ${user.last_name}`

const canCreate = async ({ actor }: { actor: Actor | null }): Promise<boolean> =>
  actor?.isStudent === true && (await new StudyRoomPilotQuery().call({ actor }).executeTakeFirst()) !== undefined

export default (router: Router): void => {
  router.post(ROOMS, roles("student"), hidden, async (c) => {
    const { name } = await readJson(c, PrivateRoomBody)
    const result = await new CreatePrivateStudyRoom({
      rooms: new PrivateStudyRoomRepository(),
      policy: canCreate,
      clock: systemClock,
      eventLog: new EventLogRepository(),
    }).call({ actor: c.var.actor, name: squish(name) })
    if (!result.ok && result.code === "invalid")
      return redirectTo(c, "/salle-de-revision", { alert: t("classroom.private_study_rooms.create.invalid") })
    return sendResult(c, result, (room) => redirectTo(c, roomPath(room.publicId)))
  })

  router.get(`${ROOMS}/:public_id`, roles("student"), secret(), hidden, async (c) => {
    const access = await new PrivateStudyRoomsQuery().access({ actor: c.var.actor, publicId: c.req.param("public_id") })
    if (!access) return notFound(c)

    const { room, canManage, owner } = access
    const query = new StudyRoomScreensQuery()
    const invitations = canManage ? await query.invitations({ roomId: room.id, at: new Date() }) : []
    return c.json<PrivateStudyRoomModel>({
      publicId: room.public_id,
      name: room.name,
      ownerName: fullName(await query.owner(room.owner_id)),
      members: (await query.members(room.id)).map((member) => ({
        name: fullName(member),
        admin: member.admin,
        publicId: canManage ? member.public_id : null,
      })),
      canManage,
      isOwner: owner,
      invitations: invitations.map((invitation) => ({
        publicId: invitation.public_id,
        guestName: invitation.role === "teacher" ? invitation.guest_name : null,
        expiresAt: invitation.expires_at.toISOString(),
      })),
    })
  })

  // Le lien et le code ne sont montrés que dans cette réponse : la base n'en garde que l'empreinte.
  router.post(`${ROOMS}/:public_id/invitations`, roles("student"), secret(), hidden, async (c) => {
    const roomId = c.req.param("public_id")
    const { role, guest_name } = await readJson(c, IssueInvitationBody)
    const result = await new IssuePrivateStudyRoomInvitation({
      rooms: new PrivateStudyRoomRepository(),
      clock: systemClock,
      policy: PrivateStudyRoomPolicy.manage,
    }).call({ actor: c.var.actor, roomId, role, guestName: squish(guest_name) })
    if (!result.ok && result.code === "invalid")
      return redirectTo(c, roomPath(roomId), { alert: t("classroom.private_study_rooms.issue.invalid") })
    return sendResult(c, result, ({ invitation, code }) =>
      c.json<IssuedInvitationModel>(
        {
          link: `${baseUrl(c)}/salle-de-revision/rejoindre?code=${code}`,
          code: invitation.role === "teacher" ? null : code,
          expiresAt: invitation.expiresAt.toISOString(),
        },
        201,
      ),
    )
  })

  router.delete(`${ROOMS}/:public_id/invitations/:invitation_id`, roles("student"), hidden, async (c) => {
    const { public_id: roomId, invitation_id: invitationId } = c.req.param()
    const result = await new PrivateStudyRoomRepository().revokeInvitation({ actor: c.var.actor, roomId, invitationId, at: new Date() })
    return sendResult(c, result, () => redirectTo(c, roomPath(roomId)))
  })

  router.patch(`${ROOMS}/:public_id/membres/:student_id`, roles("student"), hidden, async (c) => {
    const { public_id: roomId, student_id: studentPublicId } = c.req.param()
    const { operation } = await readJson(c, RoomMemberBody)
    const result = await new PrivateStudyRoomRepository().updateMember({
      actor: c.var.actor,
      roomId,
      studentPublicId,
      operation,
      at: new Date(),
    })
    if (!result.ok && result.code === "invalid") return c.json({ error: "invalid" }, 422)
    return sendResult(c, result, () => redirectTo(c, roomPath(roomId)))
  })
}
