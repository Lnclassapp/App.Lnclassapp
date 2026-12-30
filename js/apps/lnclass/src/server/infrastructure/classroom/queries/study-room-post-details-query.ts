import { db, type StudyRoomPostsTable, type StudyRoomSessionsTable } from "@lnclass/db"
import type { Selectable } from "kysely"
import { anyId } from "#server/infrastructure/school/queries/sql.ts"
import type { PrivateStudyRoomRow } from "./private-study-rooms-query.ts"
import type { StudyRoomClassroomRow } from "./study-room-pilot-query.ts"

export type StudyRoomPostRow = Selectable<StudyRoomPostsTable>
/** authorName : le nom du compte, ou celui de l'enseignant invité ; authorRole : null pour un invité. */
type Signed = { authorName: string | null; authorRole: string | null }
/** replyTo : le message cité ; masqué, il ne porte pas le nom de son auteur. */
export type StudyRoomPostDetails = StudyRoomPostRow &
  Signed & {
    session: Selectable<StudyRoomSessionsTable> | null
    replyTo: (StudyRoomPostRow & Signed) | null
    classroom: StudyRoomClassroomRow | null
    privateStudyRoom: PrivateStudyRoomRow | null
  }

const UNSIGNED: Signed = { authorName: null, authorRole: null }

/** Charge les références réellement présentes dans les messages : une requête par nature au plus. */
export class StudyRoomPostDetailsQuery {
  /** moderation : l'écran de l'équipe lit la salle de chaque message ; les autres, sa séance et le message cité. */
  async call(posts: readonly StudyRoomPostRow[], { moderation = false }: { moderation?: boolean } = {}): Promise<StudyRoomPostDetails[]> {
    const idsOf = (column: ReferenceColumn, wanted: boolean): number[] => (wanted ? references(posts, column) : [])
    const classrooms = await byId(idsOf("classroom_id", moderation), (ids) =>
      db().selectFrom("classrooms").selectAll().where("id", "=", anyId(ids)).execute(),
    )
    const privateRooms = await byId(idsOf("private_study_room_id", moderation), (ids) =>
      db().selectFrom("private_study_rooms").selectAll().where("id", "=", anyId(ids)).execute(),
    )
    const sessions = await byId(idsOf("study_room_session_id", !moderation), (ids) =>
      db().selectFrom("study_room_sessions").selectAll().where("id", "=", anyId(ids)).execute(),
    )
    const parents = await byId(idsOf("reply_to_id", !moderation), (ids) =>
      db().selectFrom("study_room_posts").selectAll().where("id", "=", anyId(ids)).execute(),
    )
    const signatureOf = await signatures([...posts, ...[...parents.values()].filter((parent) => parent.hidden_at === null)])

    return posts.map((post) => {
      const parent = found(parents, post.reply_to_id)
      return {
        ...post,
        ...signatureOf(post),
        session: found(sessions, post.study_room_session_id),
        replyTo: parent && { ...parent, ...(parent.hidden_at === null ? signatureOf(parent) : UNSIGNED) },
        classroom: found(classrooms, post.classroom_id),
        privateStudyRoom: found(privateRooms, post.private_study_room_id),
      }
    })
  }
}

type ReferenceColumn =
  "classroom_id" | "private_study_room_id" | "study_room_session_id" | "reply_to_id" | "author_id" | "author_invitation_id"

const references = (posts: readonly StudyRoomPostRow[], column: ReferenceColumn): number[] => [
  ...new Set(posts.flatMap((post) => post[column] ?? [])),
]
const found = <T>(rows: ReadonlyMap<number, T>, id: number | null): T | null => (id === null ? null : (rows.get(id) ?? null))

async function byId<T extends { id: number }>(ids: number[], load: (ids: number[]) => Promise<T[]>): Promise<Map<number, T>> {
  return ids.length === 0 ? new Map() : new Map((await load(ids)).map((row) => [row.id, row]))
}

async function signatures(posts: readonly StudyRoomPostRow[]): Promise<(post: StudyRoomPostRow) => Signed> {
  const authors = await byId(references(posts, "author_id"), (ids) =>
    db().selectFrom("users").select(["id", "first_name", "last_name", "role"]).where("id", "=", anyId(ids)).execute(),
  )
  const guests = await byId(references(posts, "author_invitation_id"), (ids) =>
    db().selectFrom("private_study_room_invitations").select(["id", "guest_name"]).where("id", "=", anyId(ids)).execute(),
  )
  return (post) => {
    const author = found(authors, post.author_id)
    const authorRole = author?.role ?? null
    if (post.author_invitation_id !== null) return { authorName: found(guests, post.author_invitation_id)?.guest_name ?? null, authorRole }
    return { authorName: author && `${author.first_name} ${author.last_name}`, authorRole }
  }
}
