import { db, sql } from "@lnclass/db"
import { type DisplayedStage, Stage } from "@lnclass/domain/crm/entities/stage"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { SchoolUsageQuery } from "#server/infrastructure/crm/queries/school-usage-query.ts"
import { listFiltered, type SchoolFilters } from "#server/infrastructure/school/repositories/school-scope.ts"
import { anyId, anyText, countAll, currentSchoolYear } from "./sql.ts"

export type SchoolsQueryRow = {
  publicId: string
  name: string
  sigle: string | null
  drenaPublicId: string
  drenaName: string
  schoolType: string
  cycle: string
  status: string
  classroomsCount: number
  teachersCount: number
  schoolCode: string | null
  nationalCode: string | null
  teamInviteToken: string
  schoolCodeRotatedAt: Date | null
}
export type CrmCell = { stage: DisplayedStage; ownerName: string | null }
/** crm : par public_id d'école, vide sans withCrm (la liste de l'équipe « content »). */
export type SchoolsQueryPage = { rows: SchoolsQueryRow[]; totalCount: number; page: number; pages: number; crm: Map<string, CrmCell> }

type Usages = Awaited<ReturnType<SchoolUsageQuery["call"]>>

const PER_PAGE = 50
const NO_OWNER = "none"

/** La liste « Établissements » de l'équipe. */
export class SchoolsQuery {
  static readonly PER_PAGE = PER_PAGE
  static readonly NO_OWNER = NO_OWNER

  /**
   * stage : une étape affichée (Stage.DISPLAYED), calculée à la lecture, jamais stockée ; une valeur inconnue est ignorée. owner : le
   * public_id d'un membre, ou « none » pour « sans responsable ». Requêtes constantes : l'usage de toutes les écoles filtrées (avec
   * stage), sinon celui de la page seulement.
   */
  async call(
    input: SchoolFilters & {
      stage?: string | null
      owner?: string | null
      withCrm?: boolean
      page?: PageParam
      schoolYear?: string
      today?: CalendarDate
    } = {},
  ): Promise<SchoolsQueryPage> {
    const { owner = null, withCrm = false, schoolYear = currentSchoolYear(), today = toCalendarDate(systemClock.now()) } = input
    const stage = Stage.DISPLAYED.find((known) => known === input.stage) ?? null
    const hasOwner = owner !== null && !isBlank(owner)
    let scope = db().selectFrom("schools").innerJoin("drenas", "drenas.id", "schools.drena_id").where(listFiltered(input))
    if (hasOwner) scope = scope.where(ownedBy(owner))
    let usages: Usages | null = null
    if (stage) {
      usages = await usageOf(
        (await scope.select("schools.id").execute()).map(({ id }) => id),
        today,
      )
      scope = scope.where("schools.id", "=", anyId(await matchingIds(usages, stage, today)))
    }
    const { count: totalCount } = await scope.select(countAll).executeTakeFirstOrThrow()
    const { page, pages } = clampPage(input.page ?? 1, totalCount, PER_PAGE)
    const rows = await scope
      .orderBy("schools.name")
      .orderBy("schools.id")
      .offset((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .select(columns(schoolYear))
      .execute()
    const crm = withCrm || stage || hasOwner ? await crmCells(rows, usages, today) : new Map()
    return { rows, totalCount, page, pages, crm }
  }

  async find({ publicId, schoolYear = currentSchoolYear() }: { publicId: string; schoolYear?: string }): Promise<SchoolsQueryRow | null> {
    const row = await db()
      .selectFrom("schools")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("schools.public_id", "=", publicId)
      .select(columns(schoolYear))
      .executeTakeFirst()
    return row ?? null
  }

  /** Étape et responsable de lignes déjà lues (une ligne re-rendue après une modification). */
  crmFor(rows: readonly SchoolsQueryRow[], { today = toCalendarDate(systemClock.now()) }: { today?: CalendarDate } = {}) {
    return crmCells(rows, null, today)
  }
}

const ownedBy = (owner: string) =>
  owner === NO_OWNER
    ? sql<boolean>`schools.id NOT IN (SELECT school_id FROM crm_accounts WHERE owner_id IS NOT NULL)`
    : sql<boolean>`schools.id IN (SELECT school_id FROM crm_accounts WHERE owner_id IN (SELECT id FROM users WHERE public_id = ${owner}))`

const usageOf = (schoolIds: number[], today: CalendarDate): Promise<Usages> => new SchoolUsageQuery().call({ schoolIds, today })

async function matchingIds(usages: Usages, stage: DisplayedStage, today: CalendarDate): Promise<number[]> {
  const accounts = await db()
    .selectFrom("crm_accounts")
    .where("school_id", "=", anyId([...usages.keys()]))
    .select(["school_id", "stage"])
    .execute()
  const saved = new Map(accounts.map((account) => [account.school_id, account.stage]))
  return [...usages].filter(([id, usage]) => usage.stage({ saved: saved.get(id) ?? null, today }) === stage).map(([id]) => id)
}

/** Étape affichée et nom du responsable des écoles de la page (usage lu une fois, comptes une fois). */
async function crmCells(rows: readonly SchoolsQueryRow[], read: Usages | null, today: CalendarDate): Promise<Map<string, CrmCell>> {
  const schools = await db()
    .selectFrom("schools")
    .where("public_id", "=", anyText(rows.map(({ publicId }) => publicId)))
    .select(["public_id", "id"])
    .execute()
  if (schools.length === 0) return new Map()

  const ids = schools.map(({ id }) => id)
  const usages = read ?? (await usageOf(ids, today))
  const accounts = await db()
    .selectFrom("crm_accounts")
    .leftJoin("users", "users.id", "crm_accounts.owner_id")
    .where("crm_accounts.school_id", "=", anyId(ids))
    .select(["crm_accounts.school_id", "crm_accounts.stage", "users.first_name", "users.last_name"])
    .execute()
  const accountOf = new Map(accounts.map((account) => [account.school_id, account]))
  return new Map(
    schools.map(({ public_id, id }) => {
      const usage = usages.get(id)
      if (!usage) throw new Error("usage d'un établissement non lu")
      const account = accountOf.get(id)
      const ownerName = [account?.first_name, account?.last_name].filter((name) => name && !isBlank(name)).join(" ")
      return [public_id, { stage: usage.stage({ saved: account?.stage ?? null, today }), ownerName: ownerName || null }]
    }),
  )
}

const columns = (schoolYear: string) =>
  [
    "schools.public_id as publicId",
    "schools.name",
    "schools.sigle",
    "drenas.public_id as drenaPublicId",
    "drenas.name as drenaName",
    "schools.school_type as schoolType",
    "schools.cycle",
    "schools.status",
    sql<number>`(SELECT COUNT(*) FROM classrooms WHERE classrooms.school_id = schools.id AND classrooms.school_year = ${schoolYear}
      AND classrooms.status = 'active')`.as("classroomsCount"),
    sql<number>`(SELECT COUNT(*) FROM teacher_schools WHERE teacher_schools.school_id = schools.id)`.as("teachersCount"),
    "schools.school_code as schoolCode",
    "schools.national_code as nationalCode",
    "schools.team_invite_token as teamInviteToken",
    "schools.school_code_rotated_at as schoolCodeRotatedAt",
  ] as const
