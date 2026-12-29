import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { SessionDays } from "@lnclass/domain/classroom/entities/session-days"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { compareNaturally } from "./level-classrooms-query.ts"

export type State = { assignmentPublicId: string; dueOn: CalendarDate | null }
/** scopeLabel : « Tle D », « 3ème » ; states : les assignations actives seulement, sous la clé stateKey(classe, exercice). */
export type Targets = { scopeLabel: string; classrooms: Target[]; states: Map<string, State> }

export const stateKey = (classroomPublicId: string, exercisePublicId: string): string => `${classroomPublicId}/${exercisePublicId}`

const today = (): CalendarDate => toCalendarDate(systemClock.now())

/** needsSessionDays : l'enseignant n'a aucun jour de séance pour cette classe ; « Assigner » ouvre la modale (ADR-0072 §4.2). */
export class Target {
  readonly publicId: string
  readonly name: string
  readonly needsSessionDays: boolean
  readonly weekdays: readonly number[]

  constructor(fields: { publicId: string; name: string; needsSessionDays: boolean; weekdays?: readonly number[] }) {
    this.publicId = fields.publicId
    this.name = fields.name
    this.needsSessionDays = fields.needsSessionDays
    this.weekdays = fields.weekdays ?? []
  }

  /** La prochaine séance, strictement après `on` : la date que « Assigner » écrit avant l'appui et que le use case enregistre ; null sans jours. */
  nextSessionOn(on: CalendarDate = today()): CalendarDate | null {
    return new SessionDays({ weekdays: this.weekdays }).nextAfter(on)
  }
}

/** Les classes de l'enseignant où assigner un exercice depuis le catalogue : deux requêtes au plus. */
export class CatalogAssignmentTargetsQuery {
  /** schoolId : l'établissement courant (ADR-0094 §4.6) ; today : fixe l'année scolaire (ADR-0041). null : cours inconnu. */
  async call(input: {
    teacherId: number
    schoolId: number | null
    courseSlug: string
    exercisePublicIds: string[]
    today?: CalendarDate
  }): Promise<Targets | null> {
    const course = await db()
      .selectFrom("courses")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .leftJoin("series", "series.id", "courses.series_id")
      .where("courses.slug", "=", input.courseSlug)
      .select(["courses.level_id as levelId", "courses.series_id as seriesId", "levels.name as levelName", "series.name as seriesName"])
      .executeTakeFirst()
    if (!course) return null

    // Une ligne par (classe, assignation active d'un exercice demandé), une seule ligne sans assignation. La règle de l'élève
    // (LevelAudience) : le niveau du cours et, si le cours a une série, cette série ; sans série, toutes.
    const { rows } = await sql<{
      publicId: string
      name: string
      weekdays: number[]
      exercisePublicId: string | null
      assignmentPublicId: string
      dueOn: CalendarDate | null
    }>`
      SELECT classrooms.public_id AS "publicId", classrooms.name,
             ARRAY(SELECT weekday FROM classroom_session_days csd
                    WHERE csd.teacher_id = teacher_classrooms.teacher_id AND csd.classroom_id = classrooms.id
                      AND csd.weekday = ANY(${[...SessionDays.WEEKDAYS]}::int[]) ORDER BY weekday) AS weekdays,
             states.exercise_public_id AS "exercisePublicId", states.public_id AS "assignmentPublicId", states.due_on AS "dueOn"
        FROM classrooms
        JOIN teacher_classrooms ON teacher_classrooms.classroom_id = classrooms.id
        LEFT JOIN (SELECT ca.classroom_id, ca.public_id, ca.due_on, exercises.public_id AS exercise_public_id
                     FROM classroom_assignments ca JOIN exercises ON exercises.id = ca.assignable_id
                    WHERE ca.status = 'active' AND ca.assignable_type = 'Exercise' AND exercises.public_id = ANY(${input.exercisePublicIds}::text[])
                  ) states ON states.classroom_id = classrooms.id
       WHERE teacher_classrooms.teacher_id = ${input.teacherId} AND classrooms.school_id = ${input.schoolId} AND classrooms.status = 'active'
         AND classrooms.level_id = ${course.levelId} AND classrooms.school_year = ${SchoolYear.current(input.today ?? today())}
         AND (${course.seriesId}::bigint IS NULL OR classrooms.series_id = ${course.seriesId})`.execute(db())

    const classrooms = new Map<string, Target>()
    const states = new Map<string, State>()
    for (const { publicId, name, weekdays, exercisePublicId, assignmentPublicId, dueOn } of rows) {
      if (!classrooms.has(publicId)) {
        classrooms.set(publicId, new Target({ publicId, name, weekdays, needsSessionDays: weekdays.length === 0 }))
      }
      if (exercisePublicId !== null) states.set(stateKey(publicId, exercisePublicId), { assignmentPublicId, dueOn })
    }
    return {
      scopeLabel: [course.levelName, course.seriesName].filter((label) => label !== null).join(" "),
      classrooms: [...classrooms.values()].sort((a, b) => compareNaturally(a.name, b.name)),
      states,
    }
  }
}
