import { db, transaction } from "@lnclass/db"
import type { StudyRoomPilotRepositoryPort, StudyRoomPilotScope } from "@lnclass/domain/classroom/ports/study-room-pilot-repository-port"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import { AuditLogRepository } from "../../identity/repositories/audit-log-repository.ts"
import { StudyRoomPilotQuery } from "../queries/study-room-pilot-query.ts"

type Target = { id: number; study_room_pilot: boolean }

/** Une cible du pilote et sa trace, dans la même transaction ; ne rien changer ne trace rien. */
export class StudyRoomPilotRepository implements StudyRoomPilotRepositoryPort {
  set(input: { scope: StudyRoomPilotScope; key: string; enabled: boolean; actorId: number }): Promise<Result> {
    const { scope, key, enabled, actorId } = input
    return transaction<Result>(async () => {
      const target = scope === "level" ? await this.#lockLevel(key) : await this.#lockClassroom(key)
      if (!target) return failure("not_found")

      if (target.study_room_pilot !== enabled) {
        const now = new Date()
        await db()
          .updateTable(scope === "level" ? "levels" : "classrooms")
          .set({ study_room_pilot: enabled, updated_at: now })
          .where("id", "=", target.id)
          .execute()
        await new AuditLogRepository().record({
          action: "study_room.pilot_changed",
          actorId,
          at: now,
          subjectType: scope === "level" ? "Level" : "Classroom",
          subjectId: target.id,
          metadata: { enabled },
        })
      }
      return success()
    })
  }

  #lockLevel(slug: string): Promise<Target | undefined> {
    return db().selectFrom("levels").select(["id", "study_room_pilot"]).where("slug", "=", slug).forUpdate().executeTakeFirst()
  }

  /** Une classe active de l'année en cours, dans un établissement actif. */
  #lockClassroom(publicId: string): Promise<Target | undefined> {
    return StudyRoomPilotQuery.currentClassrooms()
      .select(["classrooms.id", "classrooms.study_room_pilot"])
      .where("classrooms.public_id", "=", publicId)
      .forUpdate("classrooms")
      .executeTakeFirst()
  }
}
