import { db, type StudyRoomSessionsTable } from "@lnclass/db"
import type { Selectable } from "kysely"
import { StudyRoomPilotQuery } from "./study-room-pilot-query.ts"

export type StudyRoomSessionRow = Selectable<StudyRoomSessionsTable>

const UPCOMING_LIMIT = 50

/** Les lectures que les contrôleurs de Rails font eux-mêmes pour les écrans des salles et du pilote. */
export class StudyRoomScreensQuery {
  /** À exécuter par l'appelant. */
  session(id: number) {
    return db().selectFrom("study_room_sessions").selectAll().where("id", "=", id)
  }

  /** L'espace d'une classe : ses séances non terminées, et le nombre de ses messages visibles. */
  async classroom({ id, at }: { id: number; at: Date }) {
    const sessions = await db()
      .selectFrom("study_room_sessions")
      .select(["public_id", "title", "starts_at"])
      .where("classroom_id", "=", id)
      .where("ends_at", ">", at)
      .orderBy("starts_at")
      .limit(UPCOMING_LIMIT)
      .execute()
    const posts = await db()
      .selectFrom("study_room_posts")
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .where("classroom_id", "=", id)
      .where("hidden_at", "is", null)
      .where("kind", "in", ["announcement", "message"])
      .executeTakeFirstOrThrow()
    return { sessions, postsCount: Number(posts.count) }
  }

  owner(userId: number) {
    return db().selectFrom("users").select(["first_name", "last_name"]).where("id", "=", userId).executeTakeFirstOrThrow()
  }

  /** Les membres actifs, le propriétaire à part (il n'a pas d'adhésion). */
  members(roomId: number) {
    return db()
      .selectFrom("private_study_room_memberships as membership")
      .innerJoin("users", "users.id", "membership.student_id")
      .select(["users.public_id", "users.first_name", "users.last_name", "membership.admin"])
      .where("membership.private_study_room_id", "=", roomId)
      .where("membership.revoked_at", "is", null)
      .orderBy("membership.id")
      .execute()
  }

  invitations({ roomId, at }: { roomId: number; at: Date }) {
    return db()
      .selectFrom("private_study_room_invitations")
      .select(["public_id", "role", "guest_name", "expires_at"])
      .where("private_study_room_id", "=", roomId)
      .where("revoked_at", "is", null)
      .where("expires_at", ">", at)
      .orderBy("id")
      .execute()
  }

  pilotLevels() {
    return db().selectFrom("levels").select(["slug", "name", "study_room_pilot"]).orderBy("position").execute()
  }

  pilotSchools() {
    return db().selectFrom("schools").select(["public_id", "name"]).where("status", "=", "active").orderBy("name").execute()
  }

  pilotClassrooms(schoolPublicId: string) {
    return StudyRoomPilotQuery.currentClassrooms()
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .select(["classrooms.public_id", "classrooms.name", "classrooms.study_room_pilot", "levels.study_room_pilot as level_pilot"])
      .where("schools.public_id", "=", schoolPublicId)
      .orderBy("classrooms.name")
      .execute()
  }
}
