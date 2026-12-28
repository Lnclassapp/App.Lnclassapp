import { db } from "@lnclass/db"
import { FollowUpPriority } from "@lnclass/domain/classroom/entities/follow-up-priority"
import { LevelShortName } from "@lnclass/domain/classroom/entities/level-short-name"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { type MaterialTag, TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import { anyId } from "#server/infrastructure/school/queries/sql.ts"
import { compareNaturally } from "./level-classrooms-query.ts"

type ClassroomFields = {
  publicId: string
  name: string
  levelName: string
  activeStudentsCount: number
  activeAssignmentsCount: number
  lateStudentsCount: number
  lateAssignmentsCount: number
}

/**
 * lateStudentsCount : élèves présents qui n'ont pas terminé au moins une assignation active échue (avant today) ; lateAssignmentsCount :
 * ces assignations échues qu'au moins un élève présent n'a pas terminées.
 */
export class TeacherHomeClassroomRow {
  readonly publicId: string
  readonly name: string
  readonly levelName: string
  readonly activeStudentsCount: number
  readonly activeAssignmentsCount: number
  readonly lateStudentsCount: number
  readonly lateAssignmentsCount: number

  constructor(fields: ClassroomFields) {
    this.publicId = fields.publicId
    this.name = fields.name
    this.levelName = fields.levelName
    this.activeStudentsCount = fields.activeStudentsCount
    this.activeAssignmentsCount = fields.activeAssignmentsCount
    this.lateStudentsCount = fields.lateStudentsCount
    this.lateAssignmentsCount = fields.lateAssignmentsCount
  }

  get isToFollow(): boolean {
    const { activeStudentsCount: students, lateStudentsCount: lateStudents, activeAssignmentsCount: activeAssignments } = this
    return FollowUpPriority.isToFollow({ students, lateStudents, activeAssignments })
  }

  rank(position: number): readonly [number, number, number] {
    return FollowUpPriority.rank({ lateStudents: this.lateStudentsCount, activeAssignments: this.activeAssignmentsCount, position })
  }
}

/** Une bulle « Cours » : label « 3ème », « Tle D » ; shortLabel « 3e », « Tle D » ; seriesSlug null pour une classe sans série. */
export type TeacherHomeCourseLevel = { levelSlug: string; seriesSlug: string | null; label: string; shortLabel: string }
type RowFields = {
  schoolName: string | null
  schoolSigle: string | null
  materials: MaterialTag[]
  classrooms: TeacherHomeClassroomRow[]
  courseLevels: TeacherHomeCourseLevel[]
}

/** materials : celles de l'établissement courant, dans l'ordre (ADR-0103) ; seule, elle choisit l'illustration des bulles « Cours ». */
export class TeacherHomeQueryRow {
  readonly schoolName: string | null
  readonly schoolSigle: string | null
  readonly materials: MaterialTag[]
  readonly classrooms: TeacherHomeClassroomRow[]
  readonly courseLevels: TeacherHomeCourseLevel[]

  constructor({ schoolName, schoolSigle, materials, classrooms, courseLevels }: RowFields) {
    this.schoolName = schoolName
    this.schoolSigle = schoolSigle
    this.materials = materials
    this.classrooms = classrooms
    this.courseLevels = courseLevels
  }

  get isSeveralMaterials(): boolean {
    return this.materials.length > 1
  }

  /** Les classes à suivre, la plus urgente d'abord (FollowUpPriority). */
  get toFollow(): TeacherHomeClassroomRow[] {
    return this.classrooms
      .map((classroom, position) => ({ classroom, rank: classroom.rank(position) }))
      .filter(({ classroom }) => classroom.isToFollow)
      .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.rank[2] - b.rank[2])
      .map(({ classroom }) => classroom)
  }

  /** Les autres, dans l'ordre des classes. */
  get others(): TeacherHomeClassroomRow[] {
    return this.classrooms.filter((classroom) => !classroom.isToFollow)
  }
}

/** L'accueil enseignant (TR-05) : l'établissement courant, ses matières, ses classes de l'année et leurs niveaux. */
export class TeacherHomeQuery {
  /** schoolId : l'établissement courant (ADR-0094 §4.6) ; today : fixe l'année scolaire (ADR-0041). */
  async call(input: { teacherId: number; schoolId: number; today?: CalendarDate }): Promise<TeacherHomeQueryRow> {
    const { teacherId, schoolId, today = toCalendarDate(systemClock.now()) } = input
    const materials = await new TeacherMaterialsQuery().tagsFor({ teacherIds: [teacherId], schoolId })
    const rows = await classroomRows(teacherId, schoolId, today)
    const school = await db().selectFrom("schools").where("id", "=", schoolId).select(["name", "sigle"]).executeTakeFirst()
    const sigle = school?.sigle ?? null
    return new TeacherHomeQueryRow({
      schoolName: school?.name ?? null,
      schoolSigle: isBlank(sigle) ? null : sigle,
      materials: materials.get(teacherId) ?? [],
      classrooms: await classrooms(rows, today),
      courseLevels: courseLevels(rows),
    })
  }
}

type ClassroomRow = Awaited<ReturnType<typeof classroomRows>>[number]
type Assignment = { id: number; classroom_id: number; due_on: CalendarDate | null }

/** Les niveaux enseignés se lisent sur les mêmes lignes que les classes : aucune requête de plus (UDR-0069 §3.3). */
const classroomRows = (teacherId: number, schoolId: number, today: CalendarDate) =>
  db()
    .selectFrom("classrooms")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .innerJoin("teacher_classrooms", "teacher_classrooms.classroom_id", "classrooms.id")
    .leftJoin("series", "series.id", "classrooms.series_id")
    .where("teacher_classrooms.teacher_id", "=", teacherId)
    .where("classrooms.school_id", "=", schoolId)
    .where("classrooms.status", "=", "active")
    .where("classrooms.school_year", "=", SchoolYear.current(today))
    .select([
      "classrooms.id",
      "classrooms.public_id as publicId",
      "classrooms.name",
      "levels.name as levelName",
      "levels.position",
      "levels.slug as levelSlug",
      "series.slug as seriesSlug",
      "series.name as seriesName",
    ])
    .execute()

async function classrooms(rows: ClassroomRow[], today: CalendarDate): Promise<TeacherHomeClassroomRow[]> {
  const ids = anyId(rows.map(({ id }) => id))
  const members = Map.groupBy(
    await db()
      .selectFrom("classroom_students")
      .where("classroom_id", "=", ids)
      .where("left_at", "is", null)
      .select(["classroom_id", "student_id"])
      .execute(),
    (member) => member.classroom_id,
  )
  const assignments = Map.groupBy(
    await db()
      .selectFrom("classroom_assignments")
      .where("classroom_id", "=", ids)
      .where("status", "=", "active")
      .select(["id", "classroom_id", "due_on"])
      .execute(),
    (assignment) => assignment.classroom_id,
  )
  const studentsOf = (classroomId: number): number[] => (members.get(classroomId) ?? []).map((member) => member.student_id)
  const overdueOf = (classroomId: number): Assignment[] =>
    (assignments.get(classroomId) ?? []).filter(({ due_on }) => due_on !== null && due_on < today)
  const done = members.size === 0 ? new Set<string>() : await completedPairs(rows.flatMap(({ id }) => overdueOf(id)))

  return rows
    .toSorted((a, b) => a.position - b.position || compareNaturally(a.name, b.name))
    .map(({ id, publicId, name, levelName }) => {
      const students = studentsOf(id)
      const missing = overdueOf(id).map((assignment) => students.filter((student) => !done.has(`${assignment.id}/${student}`)))
      return new TeacherHomeClassroomRow({
        publicId,
        name,
        levelName,
        activeStudentsCount: students.length,
        activeAssignmentsCount: assignments.get(id)?.length ?? 0,
        lateStudentsCount: new Set(missing.flat()).size,
        lateAssignmentsCount: missing.filter((late) => late.length > 0).length,
      })
    })
}

/** Les couples « assignation/élève » terminés, parmi les assignations échues. */
async function completedPairs(overdue: Assignment[]): Promise<Set<string>> {
  if (overdue.length === 0) return new Set()
  const ids = overdue.map(({ id }) => id)
  const rows = await db()
    .selectFrom("exercise_sessions")
    .where("status", "=", "completed")
    .where("classroom_assignment_id", "in", ids)
    .select(["classroom_assignment_id", "student_id"])
    .distinct()
    .execute()
  return new Set(rows.map((row) => `${row.classroom_assignment_id}/${row.student_id}`))
}

/**
 * Un couple (niveau, série) par bulle : « 3ème 1 » et « 3ème 2 » n'en font qu'une. Tri : position du niveau, puis la classe sans série,
 * puis le nom de la série.
 */
function courseLevels(rows: ClassroomRow[]): TeacherHomeCourseLevel[] {
  const pairs = new Map(rows.map((row) => [`${row.levelSlug}/${row.seriesSlug ?? ""}`, row]))
  return [...pairs.values()]
    .sort((a, b) => a.position - b.position || compareSeries(a.seriesName ?? "", b.seriesName ?? ""))
    .map(({ levelName, levelSlug, seriesSlug, seriesName }) => ({
      levelSlug,
      seriesSlug,
      label: seriesName === null ? levelName : `${levelName} ${seriesName}`,
      shortLabel: LevelShortName.for({ level: levelName, series: seriesName }),
    }))
}

const compareSeries = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
