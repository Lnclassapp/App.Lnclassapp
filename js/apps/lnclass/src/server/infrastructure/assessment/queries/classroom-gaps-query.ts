import { db, sql } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"

export type EssentialGaps = { essentialSlug: string; essentialName: string; courseSlug: string; pendingCount: number }
export type PendingRow = { displayName: string; openedOn: CalendarDate; failedSessionsCount: number; studentId: number }
export type LiftedRow = { displayName: string; resolvedOn: CalendarDate }
/** pending : de la lacune la plus ancienne à la plus récente ; lifted : de la plus récente à la plus ancienne. */
export type ClassroomGapsDetail = { pending: PendingRow[]; lifted: LiftedRow[] }

type GapRow = Awaited<ReturnType<typeof gapRows>>[number]

export class ClassroomGapsQuery {
  /**
   * Fiches publiées, d'un cours publié parmi courseSlugs (ceux que la page de classe affiche), où au moins un élève
   * présent a une lacune en attente ; par nombre d'élèves décroissant, puis par nom. Une requête.
   * showRoster : Access de ReadClassroomPolicy ; faux, rien n'est lu.
   */
  async summary(input: { classroomPublicId: string; courseSlugs: string[]; showRoster: boolean }): Promise<EssentialGaps[] | null> {
    if (!input.showRoster) return null
    if (input.courseSlugs.length === 0) return []

    return gaps(input.classroomPublicId)
      .where("knowledge_gaps.status", "=", "pending")
      .where("courses.slug", "in", input.courseSlugs)
      .groupBy(["essentials.id", "essentials.slug", "essentials.name", "courses.slug"])
      .orderBy(sql`COUNT(*)`, "desc")
      .orderBy("essentials.name")
      .orderBy("essentials.id")
      .select(["essentials.slug as essentialSlug", "essentials.name as essentialName", "courses.slug as courseSlug"])
      .select((eb) => eb.fn.countAll<number>().as("pendingCount"))
      .execute()
  }

  /**
   * Les lacunes en attente de la fiche, quelle que soit leur date, et celles levées (remediated ou self_corrected,
   * sans distinction) pendant l'année scolaire de la classe (ADR-0041). Une requête.
   */
  async detail(input: {
    classroomPublicId: string
    courseSlug: string
    essentialSlug: string
    schoolYear: string
    showRoster: boolean
  }): Promise<ClassroomGapsDetail | null> {
    if (!input.showRoster) return null

    return detailOf(await gapRows(input))
  }

  /** Le détail de chaque notion de la leçon qui a au moins une ligne, en une requête. → { essential_slug => détail } */
  async detailsForCourse(input: {
    classroomPublicId: string
    courseSlug: string
    schoolYear: string
  }): Promise<Map<string, ClassroomGapsDetail>> {
    const rows = await gapRows({ ...input, essentialSlug: null })
    return new Map([...Map.groupBy(rows, (row) => row.essentialSlug)].map(([slug, group]) => [slug, detailOf(group)]))
  }
}

/** Les élèves présents de la classe (ADR-0079) : adhésion non quittée, compte non anonymisé. */
function gaps(classroomPublicId: string) {
  const classroom = db().selectFrom("classrooms").where("public_id", "=", classroomPublicId).select("id")
  return db()
    .selectFrom("knowledge_gaps")
    .innerJoin("users", "users.id", "knowledge_gaps.student_id")
    .innerJoin("essentials", "essentials.id", "knowledge_gaps.essential_id")
    .innerJoin("courses", "courses.id", "essentials.course_id")
    .where("knowledge_gaps.student_id", "in", AssignmentFollowUpQuery.presentStudents(classroom).select("classroom_students.student_id"))
    .where("essentials.status", "=", "published")
    .where("courses.status", "=", "published")
}

/** Les instants de tri sont en texte : une date JavaScript perdrait les microsecondes qui départagent deux lacunes. */
function gapRows(input: { classroomPublicId: string; courseSlug: string; essentialSlug: string | null; schoolYear: string }) {
  const [from, to] = yearRange(input.schoolYear)
  let scope = gaps(input.classroomPublicId).where("courses.slug", "=", input.courseSlug)
  if (input.essentialSlug !== null) scope = scope.where("essentials.slug", "=", input.essentialSlug)
  return scope
    .where((eb) =>
      eb.or([
        eb("knowledge_gaps.status", "=", "pending"),
        eb.and([eb("knowledge_gaps.resolved_at", ">=", from), eb("knowledge_gaps.resolved_at", "<", to)]),
      ]),
    )
    .select([
      "essentials.slug as essentialSlug",
      "knowledge_gaps.status",
      "users.first_name as firstName",
      "users.last_name as lastName",
      "knowledge_gaps.created_at as createdAt",
      "knowledge_gaps.resolved_at as resolvedAt",
      "knowledge_gaps.failed_sessions_count as failedSessionsCount",
      "knowledge_gaps.student_id as studentId",
      "knowledge_gaps.id",
      sql<string>`knowledge_gaps.created_at::text`.as("openedAt"),
      sql<string>`COALESCE(knowledge_gaps.resolved_at::text, '')`.as("liftedAt"),
    ])
    .execute()
}

/** « 2026-2027 » → du 1er septembre 2026 au 1er septembre 2027 (exclu), à l'heure d'Abidjan. */
function yearRange(schoolYear: string): [Date, Date] {
  const first = Number.parseInt(schoolYear.slice(0, 4), 10) || 0
  const opening = (year: number): Date =>
    startOfDay(`${String(year).padStart(4, "0")}-${String(SchoolYear.START_MONTH).padStart(2, "0")}-01`)
  return [opening(first), opening(first + 1)]
}

const compare = (a: string, b: string): number => Number(a > b) - Number(a < b)

function detailOf(rows: GapRow[]): ClassroomGapsDetail {
  const displayName = (row: GapRow): string => `${row.firstName} ${row.lastName}`
  const pending = rows.filter((row) => row.status === "pending").sort((a, b) => compare(a.openedAt, b.openedAt) || a.id - b.id)
  const lifted = rows.filter((row) => row.status !== "pending").sort((a, b) => compare(b.liftedAt, a.liftedAt) || b.id - a.id)
  return {
    pending: pending.map((row) => ({
      displayName: displayName(row),
      openedOn: toCalendarDate(row.createdAt),
      failedSessionsCount: row.failedSessionsCount,
      studentId: row.studentId,
    })),
    lifted: lifted.flatMap((row) =>
      row.resolvedAt ? [{ displayName: displayName(row), resolvedOn: toCalendarDate(row.resolvedAt) }] : [],
    ),
  }
}
