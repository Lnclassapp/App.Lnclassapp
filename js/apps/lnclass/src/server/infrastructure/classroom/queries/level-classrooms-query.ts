import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"

/** full : l'effectif actif atteint le plafond. Jamais l'effectif, le plafond, un enseignant, un élève ni le jeton (IL-04). */
export type LevelClassroomsQueryRow = { publicId: string; name: string; full: boolean }

/** Les classes de la cascade de l'élève : actives, de l'année, d'un niveau d'un établissement actif. */
export class LevelClassroomsQuery {
  /** À lire dans une requête qui porte classrooms. */
  static readonly FULL = sql<boolean>`((SELECT COUNT(*) FROM classroom_students
    WHERE classroom_students.classroom_id = classrooms.id AND classroom_students.left_at IS NULL) >= classrooms.max_students)`

  /** Lecture publique, sans use case (ADR-0062). Établissement inconnu ou inactif, niveau inconnu → []. */
  async call(input: { schoolPublicId: string | null; levelSlug: string | null; schoolYear?: string }): Promise<LevelClassroomsQueryRow[]> {
    const rows = await db()
      .selectFrom("classrooms")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .where("schools.public_id", "=", input.schoolPublicId)
      .where("schools.status", "=", "active")
      .where("levels.slug", "=", input.levelSlug)
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", input.schoolYear ?? SchoolYear.current(today()))
      .select(["classrooms.public_id as publicId", "classrooms.name", LevelClassroomsQuery.FULL.as("full")])
      .execute()
    return rows.sort((a, b) => compareNaturally(a.name, b.name))
  }
}

const today = (): CalendarDate => toCalendarDate(systemClock.now())

const parts = (name: string): (number | string)[] => (name.match(/\d+|\D+/g) ?? []).map((part) => (/^\d/.test(part) ? Number(part) : part))

/** « 3e 2 » avant « 3e 10 » : les nombres se comparent comme des nombres, et passent avant le texte. */
export function compareNaturally(a: string, b: string): number {
  const [left, right] = [parts(a), parts(b)]
  for (const [index, part] of left.entries()) {
    const other = right[index]
    if (other === undefined) return 1
    if (part === other) continue
    if (typeof part !== typeof other) return typeof part === "number" ? -1 : 1
    return part < other ? -1 : 1
  }
  return left.length - right.length
}
