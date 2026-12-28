import { db, type PrivateStudyRoomsTable, sql } from "@lnclass/db"
import { PrivateStudyRoomPolicy } from "@lnclass/domain/classroom/policies/private-study-room-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { Selectable } from "kysely"

export type PrivateStudyRoomRow = Selectable<PrivateStudyRoomsTable>
export type PrivateStudyRoomAccess = { room: PrivateStudyRoomRow; canManage: boolean; owner: boolean }

/** Les salles privées du compte (ADR-0153) : celles dont il est propriétaire ou membre actif. */
export class PrivateStudyRoomsQuery {
  /** Une requête à compléter (tri, filtre) ; vide pour un visiteur ou tout autre rôle qu'élève. */
  call({ actor }: { actor: Actor | null }) {
    const rooms = db().selectFrom("private_study_rooms").selectAll("private_study_rooms")
    if (!actor?.isStudent) return rooms.where(sql<boolean>`false`)
    return rooms.where((eb) =>
      eb.or([
        eb("private_study_rooms.owner_id", "=", actor.userId),
        eb("private_study_rooms.id", "in", activeMemberships(actor.userId).select("private_study_room_id")),
      ]),
    )
  }

  async access({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<PrivateStudyRoomAccess | null> {
    const room = await this.call({ actor }).where("private_study_rooms.public_id", "=", publicId).executeTakeFirst()
    if (!room || !actor) return null
    const owner = room.owner_id === actor.userId
    const member = owner
      ? undefined
      : await activeMemberships(actor.userId)
          .where("private_study_room_id", "=", room.id)
          .select(["admin", "revoked_at"])
          .executeTakeFirst()
    const membership = member ? { admin: member.admin, revokedAt: member.revoked_at } : null
    return { room, canManage: PrivateStudyRoomPolicy.manage({ actor, ownerId: room.owner_id, membership }), owner }
  }
}

const activeMemberships = (studentId: number) =>
  db().selectFrom("private_study_room_memberships").where("student_id", "=", studentId).where("revoked_at", "is", null)
