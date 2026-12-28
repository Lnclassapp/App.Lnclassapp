import { db, sql } from "@lnclass/db"
import { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { SqlBool } from "kysely"
import { type MaterialTag, TeacherMaterialsQuery } from "../../identity/queries/teacher-materials-query.ts"

/** audience : vide sans classe de l'année ; materials : ses matières de l'établissement courant, dans l'ordre (ADR-0103). */
export class TeacherAudienceScope {
  readonly audience: LevelAudience
  readonly materials: MaterialTag[]

  constructor({ audience, materials }: { audience: LevelAudience; materials: MaterialTag[] }) {
    this.audience = audience
    this.materials = materials
  }

  get materialIds(): number[] {
    return this.materials.map(({ id }) => id)
  }

  /** Au-delà d'une matière seulement, le catalogue se range par matière et propose le filtre (UDR-0126 §2). */
  get isSeveralMaterials(): boolean {
    return this.materials.length > 1
  }
}

/** La portée du catalogue d'un enseignant : ses matières et les (niveau, série) de ses classes actives de l'année. */
export class TeacherAudienceQuery {
  /** schoolId : l'établissement courant (ADR-0094 §4.6). */
  async call({
    teacherId,
    schoolId,
    today = toCalendarDate(new Date()),
  }: {
    teacherId: number
    schoolId: number | null
    today?: CalendarDate
  }): Promise<TeacherAudienceScope> {
    const rows = await db()
      .selectFrom("classrooms")
      .innerJoin("teacher_classrooms", "teacher_classrooms.classroom_id", "classrooms.id")
      .where("teacher_classrooms.teacher_id", "=", teacherId)
      .where(sql<SqlBool>`classrooms.school_id = ${schoolId}`)
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", SchoolYear.current(today))
      .select(["classrooms.level_id", "classrooms.series_id"])
      .distinct()
      .execute()
    const tags = await new TeacherMaterialsQuery().tagsFor({ teacherIds: [teacherId], schoolId })
    return new TeacherAudienceScope({
      audience: new LevelAudience({ pairs: rows.map(({ level_id, series_id }) => [level_id, series_id]) }),
      materials: tags.get(teacherId) ?? [],
    })
  }
}
