import { db, sql } from "@lnclass/db"
import type { ActivityRole } from "@lnclass/domain/analytics/entities/activity-rules"
import type { CallReason } from "@lnclass/domain/analytics/entities/call-list"
import type { InterviewState } from "@lnclass/domain/analytics/entities/user-interview"
import { type UserSegment, UserSegments } from "@lnclass/domain/analytics/entities/user-segments"
import type { UserUsage } from "@lnclass/domain/analytics/entities/user-usage"
import type {
  UserUsageChoice,
  UserUsageEvent,
  UserUsageFilters,
  UserUsagePage,
  UserUsageReadPort,
  UserUsageRole,
} from "@lnclass/domain/analytics/ports/user-usage-read-port"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import { Sql } from "./sql.ts"

const ROLE_OF = { students: "student", teachers: "teacher", school_admins: "school_admin" } as const satisfies Record<
  UserUsageRole,
  ActivityRole
>
const WINDOW = 90
const THIRTY = 30
const SEVEN = 7
const MAX_PUBLIC_ID = 40
const MAX_EVENTS = 100

type Fragment = RawBuilder<unknown>
/** `base` : conditions sur `u` ; `scored` : conditions sur la ligne calculée. */
type Read = {
  roles: readonly UserUsageRole[]
  base: Fragment[]
  scored: Fragment[]
  today: CalendarDate
  limit: number
  offset: number
}

const APP_CLAUSES = {
  installed: sql`(u.app_opened_at IS NOT NULL OR u.android_opened_at IS NOT NULL)`,
  not_installed: sql`(u.app_opened_at IS NULL AND u.android_opened_at IS NULL)`,
}
const SEGMENT_CLAUSES: Readonly<Record<UserSegment, (today: CalendarDate) => Fragment>> = {
  new_7d: (today) => sql`signed_up_on >= ${before(today, UserSegments.NEW_WINDOW)}`,
  active: (today) => sql`last_day >= ${before(today, UserSegments.ACTIVE_WINDOW)}`,
  inactive_14d: (today) => sql`last_day <= ${before(today, UserSegments.INACTIVE_AFTER)}`,
  never_active: (today) => sql`(last_day IS NULL AND signed_up_on >= ${before(today, UserSegments.NEVER_ACTIVE_MAX_AGE)})`,
  heavy: () => sql`days_30 >= ${UserSegments.HEAVY_DAYS}`,
}
/** Une personne du rôle (corrélée à `u`) dans l'établissement : un lieu en cours seulement. */
const MEMBERSHIP: Readonly<Record<UserUsageRole, Fragment>> = {
  students: sql`SELECT 1 FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id JOIN schools s ON s.id = c.school_id
    WHERE cs.student_id = u.id AND cs.left_at IS NULL`,
  teachers: sql`SELECT 1 FROM teacher_schools ts JOIN schools s ON s.id = ts.school_id WHERE ts.teacher_id = u.id`,
  school_admins: sql`SELECT 1 FROM school_staffs st JOIN schools s ON s.id = st.school_id WHERE st.user_id = u.id AND st.archived_at IS NULL`,
}
const SCHOOL_HAS: Readonly<Record<UserUsageRole, Fragment>> = {
  students: sql`SELECT 1 FROM classrooms c JOIN classroom_students cs ON cs.classroom_id = c.id AND cs.left_at IS NULL
    JOIN users u ON u.id = cs.student_id AND u.anonymized_at IS NULL WHERE c.school_id = s.id`,
  teachers: sql`SELECT 1 FROM teacher_schools ts JOIN users u ON u.id = ts.teacher_id AND u.anonymized_at IS NULL WHERE ts.school_id = s.id`,
  school_admins: sql`SELECT 1 FROM school_staffs st JOIN users u ON u.id = st.user_id AND u.anonymized_at IS NULL
    WHERE st.school_id = s.id AND st.archived_at IS NULL`,
}

/** L'onglet « Utilisateurs » du Cockpit. Une seule requête lit une page : le total, les lignes et le temps passé sortent ensemble. */
export class UserUsageQuery implements UserUsageReadPort {
  page(input: { role: UserUsageRole; filters: UserUsageFilters; page: number; today: CalendarDate; per?: number }): Promise<UserUsagePage> {
    const { role, filters, page, today, per = 50 } = input
    return read({ roles: [role], ...clauses(role, filters, today), today, limit: per, offset: (page - 1) * per })
  }

  /** Qui appeler : avec numéro, non interviewés, les plus récemment actifs d'abord. */
  async callCandidates(input: {
    role: UserUsageRole
    today: CalendarDate
    perReason?: number
  }): Promise<Readonly<Record<CallReason, readonly UserUsage[]>>> {
    const { role, today, perReason = 50 } = input
    const candidates = async (segment: UserSegment) => {
      const scored = [SEGMENT_CLAUSES[segment](today), sql`interviewed_at IS NULL`]
      const { rows } = await read({ roles: [role], base: [sql`u.contact IS NOT NULL`], scored, today, limit: perReason, offset: 0 })
      return rows
    }
    return { heavy: await candidates("heavy"), new: await candidates("new_7d"), dropped: await candidates("inactive_14d") }
  }

  /** La fiche d'une personne ; null : inconnue, anonymisée, équipe, ou identifiant qui n'est pas un texte. */
  async find({ publicId, today }: { publicId: unknown; today: CalendarDate }): Promise<UserUsage | null> {
    if (typeof publicId !== "string" || [...publicId].length > MAX_PUBLIC_ID) return null
    const base = [sql`u.public_id = ${publicId}`]
    const { rows } = await read({ roles: ["students", "teachers", "school_admins"], base, scored: [], today, limit: 1, offset: 0 })
    return rows[0] ?? null
  }

  /** Les faits les plus récents d'une personne ; `active_day` (un marqueur) et les propriétés ne sortent pas. */
  async recentEvents({ userId, limit = 30 }: { userId: number; limit?: number }): Promise<UserUsageEvent[]> {
    const rows = await db()
      .selectFrom("analytics_events")
      .where("user_id", "=", userId)
      .where("name", "!=", "active_day")
      .orderBy("occurred_at", "desc")
      .orderBy("id", "desc")
      .limit(Math.min(Math.max(Math.trunc(limit), 1), MAX_EVENTS))
      .select(["name", "occurred_at"])
      .execute()
    return rows.map((row) => ({ name: row.name, occurredAt: row.occurred_at }))
  }

  /** Les établissements où le rôle a au moins une personne. */
  async schools({ role }: { role: UserUsageRole }): Promise<UserUsageChoice[]> {
    return Sql.rows(sql<UserUsageChoice>`
      SELECT s.public_id AS "publicId", s.name FROM schools s WHERE EXISTS (${SCHOOL_HAS[role]}) ORDER BY s.name, s.id`)
  }

  /** Les classes actives (non archivées) de l'établissement. */
  async classrooms({ schoolPublicId }: { schoolPublicId: string }): Promise<UserUsageChoice[]> {
    return Sql.rows(sql<UserUsageChoice>`
      SELECT c.public_id AS "publicId", c.name FROM classrooms c JOIN schools s ON s.id = c.school_id
      WHERE s.public_id = ${schoolPublicId} AND c.status = 'active' AND c.archived_at IS NULL ORDER BY c.name, c.id`)
  }

  /** Le premier jour de temps passé mesuré. */
  async measuredSince(): Promise<CalendarDate | null> {
    const [row] = await Sql.rows(sql<{ day: CalendarDate | null }>`SELECT MIN(day) AS day FROM analytics_daily_presences`)
    return row?.day ?? null
  }
}

const before = (today: CalendarDate, days: number) => Sql.day(addDays(today, -days))

function clauses(
  role: UserUsageRole,
  { school, classroom, segment, app }: UserUsageFilters,
  today: CalendarDate,
): Pick<Read, "base" | "scored"> {
  const base: Fragment[] = []
  if (school) {
    const inClassroom = classroom && role === "students" ? sql` AND c.public_id = ${classroom}` : sql``
    base.push(sql`EXISTS (${MEMBERSHIP[role]} AND s.public_id = ${school}${inClassroom})`)
  }
  if (app) base.push(APP_CLAUSES[app])
  return { base, scored: segment ? [SEGMENT_CLAUSES[segment](today)] : [] }
}

const and = (conditions: readonly Fragment[]): Fragment => (conditions.length === 0 ? sql`` : sql` AND ${sql.join(conditions, sql` AND `)}`)

type PageRow = {
  total: number
  measured: boolean
  id: number | null
  public_id: string
  first_name: string | null
  last_name: string | null
  role: ActivityRole
  contact: string | null
  signed_up_on: CalendarDate
  app_opened_at: Date | null
  android_opened_at: Date | null
  origin_source: string | null
  origin_campaign: string | null
  own_last_day: CalendarDate | null
  last_day: CalendarDate | null
  days_30: number
  contacted_at: Date | null
  interviewed_at: Date | null
  school_name: string | null
  classroom_name: string | null
  other_schools_count: number | null
  exercises: number | null
  seconds_7: number | null
  seconds_30: number | null
}

/** La brique commune : une page, les candidats à appeler et la fiche d'une personne. `total` compte au-delà de la page. */
async function read({ roles, base, scored, today, limit, offset }: Read): Promise<UserUsagePage> {
  const windowFrom = addDays(today, -(WINDOW - 1))
  const from30 = before(today, THIRTY - 1)
  const rows = await Sql.rows(sql<PageRow>`
    WITH base AS (
      SELECT u.id, u.public_id, u.first_name, u.last_name, u.role, u.contact, u.created_at::date AS signed_up_on,
             u.app_opened_at, u.android_opened_at, u.origin_source, u.origin_campaign
      FROM users u
      WHERE u.role = ANY(${roles.map((role) => ROLE_OF[role])}) AND u.anonymized_at IS NULL${and(base)}
    ),
    days AS (
      SELECT e.user_id, e.occurred_on AS day FROM analytics_events e
      WHERE e.occurred_on >= ${Sql.day(windowFrom)} AND e.user_id IN (SELECT id FROM base)
        AND e.name <> ALL(${[...UserSegments.PASSIVE_EVENTS]})
      UNION
      SELECT p.user_id, p.day FROM analytics_daily_presences p
      WHERE p.seconds > 0 AND p.day >= ${Sql.day(windowFrom)} AND p.user_id IN (SELECT id FROM base)
    ),
    act AS (
      SELECT user_id, MAX(day) AS last_day, COUNT(*) FILTER (WHERE day >= ${from30}) AS days_30 FROM days GROUP BY user_id
    ),
    scored AS (
      SELECT b.*, a.last_day AS own_last_day, COALESCE(a.last_day, f.last_active_on) AS last_day, COALESCE(a.days_30, 0) AS days_30,
             i.contacted_at, i.interviewed_at
      FROM base b
      LEFT JOIN act a ON a.user_id = b.id
      LEFT JOIN analytics_student_facts f ON f.user_id = b.id
      LEFT JOIN analytics_user_interviews i ON i.user_id = b.id
    ),
    filtered AS (SELECT * FROM scored WHERE TRUE${and(scored)}),
    paged AS (SELECT * FROM filtered ORDER BY last_day DESC NULLS LAST, id DESC LIMIT ${limit} OFFSET ${offset}),
    place AS (
      (SELECT DISTINCT ON (cs.student_id) cs.student_id AS user_id, s.name AS school_name, c.name AS classroom_name, 0 AS other_schools_count
       FROM classroom_students cs JOIN classrooms c ON c.id = cs.classroom_id JOIN schools s ON s.id = c.school_id
       WHERE cs.student_id IN (SELECT id FROM paged)
       ORDER BY cs.student_id, (cs.left_at IS NULL) DESC, cs."primary" DESC, cs.left_at DESC NULLS FIRST, cs.id DESC)
      UNION ALL
      (SELECT DISTINCT ON (ts.teacher_id) ts.teacher_id, s.name, NULL::varchar, (COUNT(*) OVER (PARTITION BY ts.teacher_id) - 1)::int
       FROM teacher_schools ts JOIN schools s ON s.id = ts.school_id
       WHERE ts.teacher_id IN (SELECT id FROM paged)
       ORDER BY ts.teacher_id, ts."primary" DESC, ts.id)
      UNION ALL
      (SELECT st.user_id, s.name, NULL::varchar, 0
       FROM school_staffs st JOIN schools s ON s.id = st.school_id
       WHERE st.archived_at IS NULL AND st.user_id IN (SELECT id FROM paged))
    ),
    exercises AS (
      SELECT student_id, COUNT(*) AS n FROM exercise_sessions
      WHERE status = 'completed' AND student_id IN (SELECT id FROM paged WHERE role = 'student') GROUP BY student_id
    ),
    seconds AS (
      SELECT user_id, SUM(seconds) FILTER (WHERE day >= ${before(today, SEVEN - 1)}) AS seconds_7, SUM(seconds) AS seconds_30
      FROM analytics_daily_presences WHERE day >= ${from30} AND user_id IN (SELECT id FROM paged) GROUP BY user_id
    )
    SELECT (SELECT COUNT(*) FROM filtered) AS total, EXISTS (SELECT 1 FROM analytics_daily_presences) AS measured,
           p.id, p.public_id, p.first_name, p.last_name, p.role, p.contact, p.signed_up_on, p.app_opened_at, p.android_opened_at,
           p.origin_source, p.origin_campaign, p.own_last_day, p.last_day, p.days_30, p.contacted_at, p.interviewed_at,
           pl.school_name, pl.classroom_name, pl.other_schools_count, ex.n AS exercises, sec.seconds_7, sec.seconds_30
    FROM (SELECT 1) one
    LEFT JOIN paged p ON TRUE
    LEFT JOIN place pl ON pl.user_id = p.id
    LEFT JOIN exercises ex ON ex.student_id = p.id
    LEFT JOIN seconds sec ON sec.user_id = p.id
    ORDER BY p.last_day DESC NULLS LAST, p.id DESC`)
  return { rows: rows.flatMap((row) => (row.id === null ? [] : [usageFrom(row, row.id, windowFrom)])), total: rows[0]?.total ?? 0 }
}

/** Temps passé : null tant qu'aucune présence n'a jamais été mesurée. Un dernier jour hors fenêtre vient des faits de l'élève. */
const usageFrom = (row: PageRow, userId: number, windowFrom: CalendarDate): UserUsage => ({
  publicId: row.public_id,
  userId,
  firstName: row.first_name,
  lastName: row.last_name,
  role: row.role,
  contact: row.contact,
  schoolName: row.school_name,
  classroomName: row.classroom_name,
  otherSchoolsCount: row.other_schools_count ?? 0,
  signedUpOn: row.signed_up_on,
  lastActiveOn: row.last_day,
  lastActiveBeyondWindow: row.last_day !== null && row.own_last_day === null && row.last_day < windowFrom,
  activeDays30: row.days_30,
  exercisesCompleted: row.role === "student" ? (row.exercises ?? 0) : null,
  seconds7: row.measured ? (row.seconds_7 ?? 0) : null,
  seconds30: row.measured ? (row.seconds_30 ?? 0) : null,
  app: row.android_opened_at ? "android" : row.app_opened_at ? "pwa" : null,
  originSource: row.origin_source,
  originCampaign: row.origin_campaign,
  interviewState: stateOf(row),
})

const stateOf = ({ interviewed_at, contacted_at }: PageRow): InterviewState =>
  interviewed_at ? "interviewed" : contacted_at ? "contacted" : "none"
