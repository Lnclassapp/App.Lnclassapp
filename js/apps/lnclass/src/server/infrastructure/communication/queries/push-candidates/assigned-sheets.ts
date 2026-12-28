import { db } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"

/** Les lectures communes aux motifs d'un exercice donné : la classe principale, le niveau de l'élève, les copies rendues. */

export type Membership = { studentId: number; classroomId: number }
export type Audience = { levelId: number; seriesId: number | null }
export type SheetRow = {
  id: number
  publicId: string
  batch: string | null
  materialName: string
  levelId: number
  seriesId: number | null
}
export type Sheet<R extends SheetRow> = [R, ...R[]]

const activeMemberships = (studentIds: readonly number[]) =>
  db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .where("classroom_students.student_id", "in", studentIds)
    .where("classroom_students.left_at", "is", null)
    .where("classrooms.status", "=", "active")

/** La classe principale active, jamais une classe quittée ou archivée. */
export async function memberships(studentIds: readonly number[]): Promise<Membership[]> {
  if (studentIds.length === 0) return []
  return activeMemberships(studentIds)
    .where("classroom_students.primary", "=", true)
    .select(["classroom_students.student_id as studentId", "classroom_students.classroom_id as classroomId"])
    .execute()
}

/**
 * Règle de StudentAudienceQuery en deux lectures pour tous les élèves : les classes actives non quittées de l'année en cours ; sans
 * aucune, le niveau de la classe principale (la dernière connue).
 */
export async function audiences(members: readonly Membership[], today: CalendarDate): Promise<Map<number, Audience[]>> {
  const rows = await activeMemberships(members.map((member) => member.studentId))
    .where("classrooms.school_year", "=", SchoolYear.current(today))
    .select(["classroom_students.student_id", "classrooms.level_id as levelId", "classrooms.series_id as seriesId"])
    .distinct()
    .execute()
  const current = Map.groupBy(rows, (row) => row.student_id)
  const classrooms = await db()
    .selectFrom("classrooms")
    .where("id", "in", [...new Set(members.map((member) => member.classroomId))])
    .select(["id", "level_id as levelId", "series_id as seriesId"])
    .execute()
  const own = Map.groupBy(classrooms, (classroom) => classroom.id)
  return new Map(members.map(({ studentId, classroomId }) => [studentId, current.get(studentId) ?? own.get(classroomId) ?? []]))
}

/** Les assignations actives d'exercices publiés de ces classes, dans l'ordre où elles sont nées. */
export const publishedAssignments = (classroomIds: readonly number[]) =>
  db()
    .selectFrom("classroom_assignments")
    .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .leftJoin("essentials", "essentials.id", "exercises.essential_id")
    .where("classroom_assignments.classroom_id", "in", classroomIds)
    .where("classroom_assignments.status", "=", "active")
    .where("classroom_assignments.assignable_type", "=", "Exercise")
    .where("exercises.status", "=", "published")
    .where("exercises.archived_at", "is", null)
    .where("courses.status", "=", "published")
    .where((eb) => eb.or([eb("essentials.id", "is", null), eb("essentials.status", "=", "published")]))
    .orderBy("classroom_assignments.id")
    .select([
      "classroom_assignments.classroom_id as classroomId",
      "classroom_assignments.id",
      "classroom_assignments.public_id as publicId",
      "classroom_assignments.batch_public_id as batch",
      "materials.name as materialName",
      "courses.level_id as levelId",
      "courses.series_id as seriesId",
    ])

/** { classroomId => ses envois } : les exercices d'un même envoi ne font qu'une feuille. */
export const sheetsByClassroom = <R extends SheetRow & { classroomId: number }>(rows: readonly R[]): Map<number, Sheet<R>[]> =>
  new Map([...Map.groupBy(rows, (row) => row.classroomId)].map(([id, own]) => [id, sheetsOf(own)]))

const sheetsOf = <R extends SheetRow>(rows: readonly R[]): Sheet<R>[] =>
  [...Map.groupBy(rows, (row) => row.batch ?? row.publicId).values()].flatMap(([first, ...rest]) => (first ? [[first, ...rest]] : []))

/** UDR-0013 : rien d'un autre niveau que celui de l'élève. */
export function sheetFor<R extends SheetRow>(sheet: Sheet<R>, audience: readonly Audience[]): Sheet<R> | null {
  const [first, ...rest] = sheet.filter((row) =>
    audience.some(({ levelId, seriesId }) => row.levelId === levelId && (row.seriesId === null || row.seriesId === seriesId)),
  )
  return first ? [first, ...rest] : null
}

export const sheetKey = ([first]: Sheet<SheetRow>): string => first.batch ?? first.publicId
export const sheetUrl = (key: string): string => `/students/classroom#devoir-${key.toLowerCase()}`

/** Les copies terminées rattachées à ces assignations → a-t-il tout rendu ? */
export async function handedIn(studentIds: readonly number[], sheets: ReadonlyMap<number, Sheet<SheetRow>[]>) {
  const assignmentIds = [...sheets.values()].flat(2).map((row) => row.id)
  const rows =
    assignmentIds.length === 0
      ? []
      : await db()
          .selectFrom("exercise_sessions")
          .where("student_id", "in", studentIds)
          .where("status", "=", "completed")
          .where("classroom_assignment_id", "in", assignmentIds)
          .select(["student_id", "classroom_assignment_id"])
          .distinct()
          .execute()
  const done = new Set(rows.map((row) => `${row.student_id}:${row.classroom_assignment_id}`))
  return (studentId: number, sheet: Sheet<SheetRow>): boolean => sheet.every((row) => done.has(`${studentId}:${row.id}`))
}
