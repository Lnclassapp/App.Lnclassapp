import { db } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { anyId } from "#server/infrastructure/school/queries/sql.ts"
import { compareNaturally } from "./level-classrooms-query.ts"

export type TeachingSelectionClassroom = { publicId: string; name: string; declared: boolean }
export type TeachingSelectionLevel = { name: string; classrooms: TeachingSelectionClassroom[] }
type RowFields = { schoolName: string | null; schoolSigle: string | null; onboarded: boolean; levels: TeachingSelectionLevel[] }

export class TeachingSelectionQueryRow {
  readonly schoolName: string | null
  readonly schoolSigle: string | null
  readonly onboarded: boolean
  readonly levels: TeachingSelectionLevel[]

  constructor({ schoolName, schoolSigle, onboarded, levels }: RowFields) {
    this.schoolName = schoolName
    this.schoolSigle = schoolSigle
    this.onboarded = onboarded
    this.levels = levels
  }

  get declaredCount(): number {
    return this.levels.flatMap(({ classrooms }) => classrooms).filter(({ declared }) => declared).length
  }
}

/** Les classes actives de l'école principale et de l'année en cours, par niveau, chacune déclarée ou non. */
export class TeachingSelectionQuery {
  /** today : fixe l'année scolaire (ADR-0041). */
  async call(input: { teacherId: number; schoolId: number; today?: CalendarDate }): Promise<TeachingSelectionQueryRow> {
    const { teacherId, schoolId, today = toCalendarDate(systemClock.now()) } = input
    const classrooms = await db()
      .selectFrom("classrooms")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .where("classrooms.school_id", "=", schoolId)
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", SchoolYear.current(today))
      .select(["levels.position", "levels.name as levelName", "classrooms.id", "classrooms.public_id as publicId", "classrooms.name"])
      .execute()
    const declarations = await db()
      .selectFrom("teacher_classrooms")
      .where("teacher_id", "=", teacherId)
      .where("classroom_id", "=", anyId(classrooms.map(({ id }) => id)))
      .select("classroom_id")
      .execute()
    const declared = new Set(declarations.map(({ classroom_id }) => classroom_id))
    const school = await db().selectFrom("schools").where("id", "=", schoolId).select(["name", "sigle"]).executeTakeFirst()
    const sigle = school?.sigle ?? null
    const byLevel = Map.groupBy(
      classrooms.sort((a, b) => a.position - b.position || compareNaturally(a.name, b.name)),
      ({ position, levelName }) => `${position}/${levelName}`,
    )
    return new TeachingSelectionQueryRow({
      schoolName: school?.name ?? null,
      schoolSigle: isBlank(sigle) ? null : sigle,
      onboarded: await isOnboarded(teacherId),
      levels: [...byLevel.values()].map((rows) => ({
        name: rows[0]?.levelName ?? "",
        classrooms: rows.map(({ id, publicId, name }) => ({ publicId, name, declared: declared.has(id) })),
      })),
    })
  }
}

/** L'onboarding est un état enregistré, jamais déduit des classes déclarées. */
async function isOnboarded(teacherId: number): Promise<boolean> {
  const profile = await db()
    .selectFrom("teacher_profiles")
    .where("user_id", "=", teacherId)
    .where("onboarding_completed_at", "is not", null)
    .select("id")
    .executeTakeFirst()
  return profile !== undefined
}
