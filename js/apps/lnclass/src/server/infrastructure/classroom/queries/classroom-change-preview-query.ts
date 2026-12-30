import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { RawBuilder } from "kysely"
import { LevelClassroomsQuery } from "./level-classrooms-query.ts"

/** Les identifiants de la cascade (établissement, niveau, DRENA) replient l'étape 1 et la page de confirmation les renvoie. */
export type Side = {
  publicId: string
  name: string
  levelName: string
  levelSlug: string
  schoolName: string
  schoolPublicId: string
  drenaPublicId: string
  full: boolean
}

/** « Changer de classe » : la classe actuelle, et la classe visée relue côté serveur. */
export class ClassroomChangePreviewQuery {
  /** La classe principale active de l'élève, dans une classe active. */
  current({ studentId }: { studentId: number }): Promise<Side | null> {
    return side(sql`classrooms.status = 'active' AND EXISTS (SELECT 1 FROM classroom_students cs
      WHERE cs.classroom_id = classrooms.id AND cs.student_id = ${studentId} AND cs."primary" AND cs.left_at IS NULL)`)
  }

  /**
   * ADR-0085 §4.2 : seulement une classe que la cascade propose (active, de l'année, du niveau et de l'établissement actif envoyés).
   * La garde reste ChangeClassroom ; cette lecture ne sert qu'à montrer.
   */
  async chosen(input: {
    schoolPublicId: string | null
    levelSlug: string | null
    classroomPublicId: string | null
    schoolYear?: string
  }): Promise<Side | null> {
    if (input.classroomPublicId === null) return null
    const schoolYear = input.schoolYear ?? SchoolYear.current(toCalendarDate(systemClock.now()))
    return side(sql`classrooms.public_id = ${input.classroomPublicId} AND classrooms.status = 'active' AND classrooms.school_year = ${schoolYear}
      AND schools.public_id = ${input.schoolPublicId} AND schools.status = 'active' AND levels.slug = ${input.levelSlug}`)
  }

  /** ADR-0085 §4.1 : la classe d'un lien valide, active, d'un établissement actif. */
  async linked({ token }: { token: string | null }): Promise<Side | null> {
    if (token === null) return null
    return side(sql`classrooms.link_token = ${token} AND classrooms.status = 'active' AND schools.status = 'active'`)
  }

  /** ADR-0088 : le jeton d'une classe archivée d'un établissement actif, pour dire le motif plutôt qu'un lien mort. */
  async isArchivedLink({ token }: { token: string | null }): Promise<boolean> {
    const found = await db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .where("classrooms.link_token", "=", token)
      .where("classrooms.status", "=", "archived")
      .where("schools.status", "=", "active")
      .select("classrooms.id")
      .executeTakeFirst()
    return found !== undefined
  }
}

async function side(condition: RawBuilder<unknown>): Promise<Side | null> {
  const { rows } = await sql<Side>`
    SELECT classrooms.public_id AS "publicId", classrooms.name, levels.name AS "levelName", levels.slug AS "levelSlug",
           schools.name AS "schoolName", schools.public_id AS "schoolPublicId", drenas.public_id AS "drenaPublicId",
           ${LevelClassroomsQuery.FULL} AS "full"
      FROM classrooms
      JOIN levels ON levels.id = classrooms.level_id
      JOIN schools ON schools.id = classrooms.school_id
      JOIN drenas ON drenas.id = schools.drena_id
     WHERE ${condition} LIMIT 1`.execute(db())
  return rows[0] ?? null
}
