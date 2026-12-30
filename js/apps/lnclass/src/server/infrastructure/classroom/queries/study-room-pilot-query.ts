import { type ClassroomsTable, db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Selectable } from "kysely"

export type StudyRoomClassroomRow = Selectable<ClassroomsTable>

/** Les classes du pilote de la salle de révision (ADR-0153). Les deux lectures se complètent (tri, filtre) avant d'être exécutées. */
export class StudyRoomPilotQuery {
  /** Les classes actives de l'année en cours, dans un établissement actif ; l'appelant choisit les colonnes. */
  static currentClassrooms() {
    return db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", SchoolYear.current(toCalendarDate(systemClock.now())))
      .where("schools.status", "=", "active")
  }

  /** Celles que l'acteur ouvre : sa classe pour un élève, celles qu'il déclare dans l'établissement courant pour un enseignant. */
  call({ actor }: { actor: Actor | null }) {
    const pilot = StudyRoomPilotQuery.currentClassrooms()
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .where((eb) => eb.or([eb("classrooms.study_room_pilot", "=", true), eb("levels.study_room_pilot", "=", true)]))
      .selectAll("classrooms")
    if (actor?.isStudent) {
      const joined = db().selectFrom("classroom_students").where("student_id", "=", actor.userId).where("left_at", "is", null)
      return pilot.where("classrooms.id", "in", joined.select("classroom_id"))
    }
    if (actor?.isTeacher) {
      const { userId, schoolId } = actor
      return pilot
        .where(
          "classrooms.school_id",
          "in",
          db().selectFrom("teacher_schools").where("teacher_id", "=", userId).where("school_id", "=", schoolId).select("school_id"),
        )
        .where("classrooms.id", "in", db().selectFrom("teacher_classrooms").where("teacher_id", "=", userId).select("classroom_id"))
    }
    return pilot.where(sql<boolean>`false`)
  }
}
