import { squish } from "@lnclass/domain/shared/natural-key"
import type { ClassroomStudyRoomModel, StudyRoomPreviewModel, StudyRoomsModel } from "#contracts/classroom/study-rooms.ts"
import { truncate } from "#i18n/format.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { secret } from "#server/http/protection.ts"
import { notFound } from "#server/http/responses.ts"
import { PrivateStudyRoomsQuery } from "#server/infrastructure/classroom/queries/private-study-rooms-query.ts"
import { StudyRoomPilotQuery } from "#server/infrastructure/classroom/queries/study-room-pilot-query.ts"
import { type StudyRoomPreview, StudyRoomPreviewsQuery } from "#server/infrastructure/classroom/queries/study-room-previews-query.ts"
import { StudyRoomScreensQuery } from "#server/infrastructure/classroom/queries/study-room-screens-query.ts"
import { hidden } from "./study-room-activity.ts"

const EXCERPT_LENGTH = 60

/** L'extrait se coupe ici : le message entier ne part pas pour un écran qui n'en montre qu'une ligne. */
function previewModel({ post, session }: StudyRoomPreview = StudyRoomPreviewsQuery.NONE): StudyRoomPreviewModel | null {
  if (post) {
    const author = squish(post.authorName ?? "").split(" ")[0] ?? ""
    return { type: "post", author, excerpt: truncate(squish(post.body), { length: EXCERPT_LENGTH }), at: post.created_at.toISOString() }
  }
  return session && { type: "session", title: session.title, at: session.starts_at.toISOString() }
}

export default (router: Router): void => {
  router.get("/api/salle-de-revision", roles("student", "teacher"), secret(), hidden, async (c) => {
    const { actor } = c.var
    const privateRooms = await new PrivateStudyRoomsQuery().call({ actor }).orderBy("private_study_rooms.name").execute()
    const classrooms = await new StudyRoomPilotQuery().call({ actor }).orderBy("classrooms.name").execute()
    if (classrooms.length === 0 && privateRooms.length === 0) return notFound(c)

    const previews = await new StudyRoomPreviewsQuery().call({ classrooms, privateRooms })
    const row = (kind: "classe" | "privees") => (room: { id: number; public_id: string; name: string }) => ({
      publicId: room.public_id,
      name: room.name,
      preview: previewModel(previews.get(StudyRoomPreviewsQuery.key(kind, room.id))),
    })
    return c.json<StudyRoomsModel>({ classrooms: classrooms.map(row("classe")), privateRooms: privateRooms.map(row("privees")) })
  })

  router.get("/api/salle-de-revision/classe/:public_id", roles("student", "teacher"), secret(), hidden, async (c) => {
    const pilot = new StudyRoomPilotQuery().call({ actor: c.var.actor })
    const classroom = await pilot.where("classrooms.public_id", "=", c.req.param("public_id")).executeTakeFirst()
    if (!classroom) return notFound(c)

    const { sessions, postsCount } = await new StudyRoomScreensQuery().classroom({ id: classroom.id, at: new Date() })
    const [next] = sessions
    return c.json<ClassroomStudyRoomModel>({
      publicId: classroom.public_id,
      name: classroom.name,
      next: next ? { publicId: next.public_id, title: next.title, startsAt: next.starts_at.toISOString() } : null,
      sessionsCount: sessions.length,
      postsCount,
    })
  })
}
