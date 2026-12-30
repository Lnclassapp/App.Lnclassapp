import { db, sql } from "@lnclass/db"
import { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { ClassroomNumbering } from "@lnclass/domain/classroom/entities/classroom-numbering"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"

type Fields = {
  publicId: string
  name: string
  prefix: string
  levelSlug: string
  status: string
  maxStudents: number
  headcount: number
}

export class ClassroomSettingsQueryRow {
  readonly publicId: string
  readonly name: string
  readonly prefix: string
  readonly levelSlug: string
  readonly status: string
  readonly maxStudents: number
  readonly headcount: number

  constructor(fields: Fields) {
    this.publicId = fields.publicId
    this.name = fields.name
    this.prefix = fields.prefix
    this.levelSlug = fields.levelSlug
    this.status = fields.status
    this.maxStudents = fields.maxStudents
    this.headcount = fields.headcount
  }

  get suffix(): string {
    return ClassroomNumbering.suffixOf({ name: this.name, prefix: this.prefix })
  }

  /** Le nom saisi librement avant l'ADR-0098 ne vient pas du préfixe : il sera remplacé (UDR-0110). */
  get isFreeName(): boolean {
    return this.suffix === ""
  }

  get isArchived(): boolean {
    return this.status === "archived"
  }

  /** Place du suffixe dans les 15 caractères, après le préfixe et son espace. */
  get suffixMax(): number {
    return Classroom.NAME_MAX - [...this.prefix].length - 1
  }
}

/** Ce que la modale « Modifier la classe » préremplit. */
export class ClassroomSettingsQuery {
  /** school : { id } (la direction) ou { publicId } (l'équipe). null hors de l'établissement donné ou de l'année en cours. */
  async call(input: {
    publicId: string
    school: { id: number | null } | { publicId: string }
    on?: CalendarDate
  }): Promise<ClassroomSettingsQueryRow | null> {
    const { school } = input
    const row = await db()
      .selectFrom("classrooms")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .leftJoin("series", "series.id", "classrooms.series_id")
      .where("classrooms.public_id", "=", input.publicId)
      .where("classrooms.school_year", "=", SchoolYear.current(input.on ?? toCalendarDate(systemClock.now())))
      .where((eb) => ("id" in school ? eb("schools.id", "=", school.id) : eb("schools.public_id", "=", school.publicId)))
      .select([
        "classrooms.public_id as publicId",
        "classrooms.name",
        "levels.name as levelName",
        "series.name as seriesName",
        "levels.slug as levelSlug",
        "classrooms.status",
        "classrooms.max_students as maxStudents",
        sql<number>`(SELECT COUNT(*) FROM classroom_students cs WHERE cs.classroom_id = classrooms.id AND cs.left_at IS NULL)`.as(
          "headcount",
        ),
      ])
      .executeTakeFirst()
    if (!row) return null
    const { levelName, seriesName, ...fields } = row
    return new ClassroomSettingsQueryRow({ ...fields, prefix: ClassroomNumbering.prefix({ levelName, seriesName }) })
  }
}
