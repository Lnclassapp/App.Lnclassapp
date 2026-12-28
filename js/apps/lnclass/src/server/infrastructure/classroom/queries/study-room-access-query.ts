import { db, type PrivateStudyRoomInvitationsTable } from "@lnclass/db"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { Selectable } from "kysely"
import { type PrivateStudyRoomRow, PrivateStudyRoomsQuery } from "./private-study-rooms-query.ts"
import { type StudyRoomClassroomRow, StudyRoomPilotQuery } from "./study-room-pilot-query.ts"

export type StudyRoomInvitationRow = Selectable<PrivateStudyRoomInvitationsTable>
export type StudyRoomScope = { classroom_id: number } | { private_study_room_id: number }
type Moderation = { moderator: boolean }
type AccessFields = Moderation &
  (
    | { kind: "classe"; room: StudyRoomClassroomRow; actor: Actor; guest: null }
    | { kind: "privees"; room: PrivateStudyRoomRow; actor: Actor; guest: null }
    | { kind: "invite"; room: PrivateStudyRoomRow; actor: null; guest: StudyRoomInvitationRow }
  )

/** Ce qu'un compte, ou un enseignant invité sans compte (guest), peut faire dans une salle. */
export class StudyRoomAccess {
  readonly kind: AccessFields["kind"]
  readonly room: StudyRoomClassroomRow | PrivateStudyRoomRow
  readonly actor: Actor | null
  readonly guest: StudyRoomInvitationRow | null
  readonly moderator: boolean

  constructor({ kind, room, actor, guest, moderator }: AccessFields) {
    this.kind = kind
    this.room = room
    this.actor = actor
    this.guest = guest
    this.moderator = moderator
  }

  get isOfficial(): boolean {
    return this.kind === "classe"
  }

  get announce(): boolean {
    return this.isOfficial && this.actor?.isTeacher === true
  }

  get isStudent(): boolean {
    return this.actor?.isStudent === true
  }

  get scope(): StudyRoomScope {
    return this.isOfficial ? { classroom_id: this.room.id } : { private_study_room_id: this.room.id }
  }

  /** Les deux colonnes d'auteur d'une écriture : le compte ou l'invitation. */
  attribution<A extends string, I extends string>({ account, invitation }: { account: A; invitation: I }): Record<A | I, number | null> {
    return { [account]: this.actor?.userId ?? null, [invitation]: this.guest?.id ?? null } as Record<A | I, number | null>
  }

  sessions() {
    return db().selectFrom("study_room_sessions").where(`study_room_sessions.${this.#column}`, "=", this.room.id)
  }

  posts() {
    return db().selectFrom("study_room_posts").where(`study_room_posts.${this.#column}`, "=", this.room.id)
  }

  get #column(): "classroom_id" | "private_study_room_id" {
    return this.isOfficial ? "classroom_id" : "private_study_room_id"
  }
}

/** Les droits de la salle, résolus à chaque requête (ADR-0153). */
export class StudyRoomAccessQuery {
  async call(input: {
    kind: string
    publicId: string
    actor: Actor | null
    guestKey?: string | null
    at: Date
  }): Promise<StudyRoomAccess | null> {
    const { kind, publicId, actor, guestKey = null, at } = input
    if (kind === "classe") {
      const room = await new StudyRoomPilotQuery().call({ actor }).where("classrooms.public_id", "=", publicId).executeTakeFirst()
      return room && actor ? new StudyRoomAccess({ room, kind, actor, guest: null, moderator: actor.isTeacher }) : null
    }
    if (kind === "privees") {
      const found = await new PrivateStudyRoomsQuery().access({ actor, publicId })
      return found && actor ? new StudyRoomAccess({ room: found.room, kind, actor, guest: null, moderator: found.canManage }) : null
    }
    return kind === "invite" && guestKey !== null && !isBlank(guestKey) ? guestAccess(publicId, guestKey, at) : null
  }
}

/** Un enseignant invité : son invitation activée, ni révoquée ni expirée. */
async function guestAccess(publicId: string, guestKey: string, at: Date): Promise<StudyRoomAccess | null> {
  const room = await db().selectFrom("private_study_rooms").selectAll().where("public_id", "=", publicId).executeTakeFirst()
  if (!room) return null
  const guest = await db()
    .selectFrom("private_study_room_invitations")
    .selectAll()
    .where("private_study_room_id", "=", room.id)
    .where("revoked_at", "is", null)
    .where("expires_at", ">", at)
    .where("role", "=", "teacher")
    .where("activated_at", "is not", null)
    .where("public_id", "=", guestKey)
    .executeTakeFirst()
  return guest ? new StudyRoomAccess({ room, kind: "invite", actor: null, guest, moderator: false }) : null
}
