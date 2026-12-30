import { db, sql } from "@lnclass/db"
import { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"

// La dernière adhésion principale : celle encore ouverte d'abord, puis la plus récemment quittée.
const LAST_FIRST = sql`classroom_students.left_at DESC NULLS FIRST, classroom_students.joined_at DESC, classroom_students.id DESC`

/** Les (niveau, série) des classes actives de l'élève pour l'année scolaire en cours, adhésions non quittées. */
export class StudentAudienceQuery {
  /** Sans classe active de l'année (retiré, classe archivée ou d'une autre année) : le niveau de sa dernière classe principale ;
   * vide s'il n'en a jamais eu. */
  async call({ studentId, today = toCalendarDate(new Date()) }: { studentId: number; today?: CalendarDate }): Promise<LevelAudience> {
    const rows = await db()
      .selectFrom("classrooms")
      .innerJoin("classroom_students", "classroom_students.classroom_id", "classrooms.id")
      .where("classroom_students.student_id", "=", studentId)
      .where("classroom_students.left_at", "is", null)
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", SchoolYear.current(today))
      .select(["classrooms.level_id", "classrooms.series_id"])
      .distinct()
      .execute()
    const known = rows.length > 0 ? rows : await this.lastKnown(studentId)
    return new LevelAudience({ pairs: known.map(({ level_id, series_id }) => [level_id, series_id]) })
  }

  private lastKnown(studentId: number): Promise<{ level_id: number; series_id: number | null }[]> {
    return db()
      .selectFrom("classroom_students")
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .where("classroom_students.student_id", "=", studentId)
      .where("classroom_students.primary", "=", true)
      .orderBy(LAST_FIRST)
      .limit(1)
      .select(["classrooms.level_id", "classrooms.series_id"])
      .execute()
  }
}
