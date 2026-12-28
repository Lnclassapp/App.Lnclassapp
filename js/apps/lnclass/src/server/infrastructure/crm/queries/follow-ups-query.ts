import { db, sql } from "@lnclass/db"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { SqlBool } from "kysely"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { fullName } from "./assignable-members-query.ts"

export type FollowUpsQueryRow = {
  publicId: string
  schoolId: number
  schoolPublicId: string
  schoolName: string
  drenaName: string
  assigneePublicId: string
  assigneeName: string
  assigneeAvailable: boolean
  dueOn: CalendarDate
  reason: string
  ownerId: number | null
}
export type FollowUpsPage = { rows: FollowUpsQueryRow[]; totalCount: number; page: number; pages: number }

const PER_PAGE = 25
const AVAILABLE = sql<boolean>`(users.anonymized_at IS NULL AND users.role = 'team'
  AND users.team_role IN (${sql.join(ManageCrmPolicy.TEAM_ROLES)}))`

/** Les relances ouvertes, leur destinataire, leur école et son responsable, par échéance. */
const open = () =>
  db()
    .selectFrom("crm_follow_ups")
    .innerJoin("users", "users.id", "crm_follow_ups.assignee_id")
    .innerJoin("schools", "schools.id", "crm_follow_ups.school_id")
    .innerJoin("drenas", "drenas.id", "schools.drena_id")
    .leftJoin("crm_accounts", "crm_accounts.school_id", "crm_follow_ups.school_id")
    .where("crm_follow_ups.status", "=", "open")
type Scope = ReturnType<typeof open>

async function read(scope: Scope): Promise<FollowUpsQueryRow[]> {
  const rows = await scope
    .orderBy("crm_follow_ups.due_on")
    .orderBy("crm_follow_ups.id")
    .select([
      "crm_follow_ups.public_id as publicId",
      "crm_follow_ups.school_id as schoolId",
      "schools.public_id as schoolPublicId",
      "schools.name as schoolName",
      "drenas.name as drenaName",
      "users.public_id as assigneePublicId",
      "users.first_name",
      "users.last_name",
      AVAILABLE.as("assigneeAvailable"),
      "crm_follow_ups.due_on as dueOn",
      "crm_follow_ups.reason",
      "crm_accounts.owner_id as ownerId",
    ])
    .execute()
  return rows.map(({ first_name, last_name, ...row }) => ({ ...row, assigneeName: fullName(first_name, last_name) }))
}

async function paginate(scope: Scope, asked: PageParam): Promise<FollowUpsPage> {
  const { totalCount } = await scope.select((eb) => eb.fn.countAll<number>().as("totalCount")).executeTakeFirstOrThrow()
  const { page, pages } = clampPage(asked, totalCount, PER_PAGE)
  return { rows: await read(scope.offset((page - 1) * PER_PAGE).limit(PER_PAGE)), totalCount, page, pages }
}

export class FollowUpsQuery {
  static readonly PER_PAGE = PER_PAGE

  async forSchool({ schoolId }: { schoolId: number }): Promise<FollowUpsQueryRow[]> {
    return read(open().where("crm_follow_ups.school_id", "=", schoolId))
  }

  /** Les échues d'abord : l'échéance croît. */
  async mine({ userId, page = 1 }: { userId: number; page?: PageParam }): Promise<FollowUpsPage> {
    return paginate(open().where("crm_follow_ups.assignee_id", "=", userId), page)
  }

  /** Relances ouvertes dont le destinataire est anonymisé ou n'est plus admin ni field. */
  async orphans({ page = 1 }: { page?: PageParam } = {}): Promise<FollowUpsPage> {
    return paginate(open().where(sql<SqlBool>`NOT ${AVAILABLE}`), page)
  }

  async find({ publicId }: { publicId: string }): Promise<FollowUpsQueryRow | null> {
    return (await read(open().where("crm_follow_ups.public_id", "=", publicId)))[0] ?? null
  }

  /** Le responsable de l'école ; aucune ligne de compte = aucun responsable. */
  async ownerId({ schoolId }: { schoolId: number }): Promise<number | null> {
    const account = await db().selectFrom("crm_accounts").where("school_id", "=", schoolId).select("owner_id").executeTakeFirst()
    return account?.owner_id ?? null
  }
}
