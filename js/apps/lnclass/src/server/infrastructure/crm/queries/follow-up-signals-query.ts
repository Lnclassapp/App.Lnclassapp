import { db, sql } from "@lnclass/db"
import { type FollowUpReason, FollowUpSignals } from "@lnclass/domain/crm/entities/follow-up-signals"
import { SchoolUsage } from "@lnclass/domain/crm/entities/school-usage"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { fullName } from "./assignable-members-query.ts"
import { SchoolUsageQuery } from "./school-usage-query.ts"

export type FollowUpSignalsQueryRow = {
  schoolId: number
  schoolPublicId: string
  schoolName: string
  drenaName: string
  ownerName: string | null
  reasons: FollowUpReason[]
}
export type FollowUpSignalsPage = { rows: FollowUpSignalsQueryRow[]; totalCount: number; page: number; pages: number }

const PER_PAGE = 25
/** Les écoles qui ont un suivi, un rattachement ou une classe : les seules où un signal peut naître. */
const CANDIDATES = sql<{ school_id: number }>`
  SELECT school_id FROM crm_accounts UNION SELECT school_id FROM crm_follow_ups WHERE status = 'open'
  UNION SELECT school_id FROM teacher_schools UNION SELECT school_id FROM school_staffs UNION SELECT school_id FROM classrooms`

const today = (): CalendarDate => toCalendarDate(systemClock.now())
const schoolIdsOf = (rows: readonly { school_id: number }[]): number[] => [...new Set(rows.map((row) => row.school_id))]
const overdue = (on: CalendarDate) =>
  db().selectFrom("crm_follow_ups").where("status", "=", "open").where("due_on", "<=", on).select("school_id")

/** Écoles à relancer et leurs raisons ; requêtes en nombre constant, quel que soit le nombre d'écoles. */
export class FollowUpSignalsQuery {
  static readonly PER_PAGE = PER_PAGE

  /** Les écoles dont je suis responsable, ou dont une relance échue m'est confiée, avec au moins un signal. */
  async mine(input: { userId: number; page?: PageParam; today?: CalendarDate }): Promise<FollowUpSignalsPage> {
    const { userId, page = 1, today: on = today() } = input
    const owned = await db().selectFrom("crm_accounts").where("owner_id", "=", userId).select("school_id").execute()
    const assigned = await overdue(on).where("assignee_id", "=", userId).execute()
    return paginate(schoolIdsOf([...owned, ...assigned]), page, on)
  }

  /** Toute l'équipe, avec au moins un signal. */
  async all({ page = 1, today: on = today() }: { page?: PageParam; today?: CalendarDate } = {}): Promise<FollowUpSignalsPage> {
    return paginate(schoolIdsOf((await CANDIDATES.execute(db())).rows), page, on)
  }
}

async function paginate(schoolIds: readonly number[], asked: PageParam, on: CalendarDate): Promise<FollowUpSignalsPage> {
  const rows = await rowsFor(schoolIds, on)
  const { page, pages } = clampPage(asked, rows.length, PER_PAGE)
  return { rows: rows.slice((page - 1) * PER_PAGE, page * PER_PAGE), totalCount: rows.length, page, pages }
}

async function rowsFor(schoolIds: readonly number[], on: CalendarDate): Promise<FollowUpSignalsQueryRow[]> {
  if (schoolIds.length === 0) return []
  const schools = await db()
    .selectFrom("schools")
    .innerJoin("drenas", "drenas.id", "schools.drena_id")
    .leftJoin("crm_accounts", "crm_accounts.school_id", "schools.id")
    .leftJoin("users", "users.id", "crm_accounts.owner_id")
    .where("schools.id", "in", schoolIds)
    .where("schools.status", "!=", "inactive")
    .select([
      "schools.id",
      "schools.public_id",
      "schools.name",
      "drenas.name as drenaName",
      "crm_accounts.stage",
      "users.id as ownerId",
      "users.first_name",
      "users.last_name",
    ])
    .execute()
  const ids = schools.map((school) => school.id)
  if (ids.length === 0) return []

  const late = new Set(schoolIdsOf(await overdue(on).where("school_id", "in", ids).distinct().execute()))
  const interactions = await db()
    .selectFrom("crm_interactions")
    .where("school_id", "in", ids)
    .groupBy("school_id")
    .select((eb) => ["school_id", eb.fn.max("occurred_at").as("lastAt")])
    .execute()
  const lastInteraction = new Map(interactions.map((row) => [row.school_id, toCalendarDate(row.lastAt)]))
  const usages = await new SchoolUsageQuery().call({ schoolIds: ids, today: on })

  return schools
    .flatMap((school) => {
      const usage = usages.get(school.id) ?? SchoolUsage.none(school.id)
      const reasons = FollowUpSignals.reasons({
        stage: usage.stage({ saved: school.stage, today: on }),
        lastActivityOn: usage.lastActivityOn,
        firstAttachedOn: usage.firstAttachedOn,
        lastInteractionOn: lastInteraction.get(school.id) ?? null,
        overdue: late.has(school.id),
        deactivated: false,
        today: on,
      })
      if (reasons.length === 0) return []
      const ownerName = school.ownerId === null ? null : fullName(school.first_name, school.last_name)
      return [
        { schoolId: school.id, schoolPublicId: school.public_id, schoolName: school.name, drenaName: school.drenaName, ownerName, reasons },
      ]
    })
    .sort((a, b) => b.reasons.length - a.reasons.length || Number(a.schoolName > b.schoolName) - Number(a.schoolName < b.schoolName))
}
