import { db, type StudyRoomSessionsTable } from "@lnclass/db"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Selectable } from "kysely"
import type { StudyRoomAccess } from "./study-room-access-query.ts"
import { type StudyRoomPostDetails, StudyRoomPostDetailsQuery } from "./study-room-post-details-query.ts"

export type StudyRoomPreview = { post: StudyRoomPostDetails | null; session: Selectable<StudyRoomSessionsTable> | null }
type RoomKind = "classe" | "privees"
type RoomColumn = "classroom_id" | "private_study_room_id"

/** Le dernier message visible et la prochaine séance de chaque salle de la liste : une requête par nature, jamais une par salle. */
export class StudyRoomPreviewsQuery {
  static readonly NONE: StudyRoomPreview = Object.freeze({ post: null, session: null })
  /** La clé d'une salle dans le résultat de `call`. */
  static readonly key = (kind: RoomKind, roomId: number): string => `${kind}/${roomId}`

  async call(input: {
    classrooms: readonly { id: number }[]
    privateRooms: readonly { id: number }[]
    at?: Date
  }): Promise<Map<string, StudyRoomPreview>> {
    const at = input.at ?? systemClock.now()
    return new Map([
      ...(await previews("classe", "classroom_id", input.classrooms, at)),
      ...(await previews("privees", "private_study_room_id", input.privateRooms, at)),
    ])
  }

  /** Une salle privée compte aussi son propriétaire, qui n'a pas d'adhésion. */
  async memberCount(access: StudyRoomAccess): Promise<number> {
    if (access.isOfficial) {
      const { count } = await db()
        .selectFrom("classroom_students")
        .where("classroom_id", "=", access.room.id)
        .where("left_at", "is", null)
        .select((eb) => eb.fn.countAll<number>().as("count"))
        .executeTakeFirstOrThrow()
      return count
    }
    const { count } = await db()
      .selectFrom("private_study_room_memberships")
      .where("private_study_room_id", "=", access.room.id)
      .where("revoked_at", "is", null)
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
    return count + 1
  }
}

async function previews(
  kind: RoomKind,
  column: RoomColumn,
  rooms: readonly { id: number }[],
  at: Date,
): Promise<[string, StudyRoomPreview][]> {
  if (rooms.length === 0) return []
  const ids = rooms.map(({ id }) => id)
  const latest = await db()
    .selectFrom("study_room_posts")
    .distinctOn(column)
    .selectAll()
    .where("hidden_at", "is", null)
    .where(column, "in", ids)
    .orderBy(column)
    .orderBy("id", "desc")
    .execute()
  const posts = new Map((await new StudyRoomPostDetailsQuery().call(latest)).map((post) => [post[column], post]))
  const next = await db()
    .selectFrom("study_room_sessions")
    .distinctOn(column)
    .selectAll()
    .where(column, "in", ids)
    .where("ends_at", ">", at)
    .orderBy(column)
    .orderBy("starts_at")
    .execute()
  const sessions = new Map(next.map((session) => [session[column], session]))
  return ids.map((id) => [StudyRoomPreviewsQuery.key(kind, id), { post: posts.get(id) ?? null, session: sessions.get(id) ?? null }])
}
