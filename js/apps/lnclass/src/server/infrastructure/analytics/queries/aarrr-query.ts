import { sql } from "@lnclass/db"
import type { AarrrFilters, AarrrFunnelStep, AarrrReadPort, AarrrStep } from "@lnclass/domain/analytics/ports/aarrr-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import { type Cache, processCache } from "./cache.ts"
import { Sql } from "./sql.ts"
import { StudentFacts } from "./student-facts.ts"

const STEPS = [
  "visits",
  "signups",
  "first_lesson_read",
  "first_exercise_completed",
  "active_week_2",
  "card_activated",
] as const satisfies readonly AarrrStep[]
type Filters = Required<AarrrFilters>

const FIRST_EVENT: Record<AarrrStep, string> = {
  visits: "visit_landed",
  signups: "signup_completed",
  first_lesson_read: "lesson_read",
  first_exercise_completed: "exercise_completed",
  active_week_2: "active_day",
  card_activated: "card_activated",
}

/** Condition de chaque marche sur `s`, un fait de l'élève : un fait n'est compté qu'à partir de l'inscription. */
const REACHED: Record<Exclude<AarrrStep, "visits">, RawBuilder<unknown>> = {
  signups: sql`TRUE`,
  first_lesson_read: sql`s.first_lesson_on IS NOT NULL`,
  first_exercise_completed: sql`s.first_exercise_on IS NOT NULL`,
  active_week_2: sql`s.active_week_2`,
  card_activated: sql`s.card_activated_on IS NOT NULL`,
}

/** L'entonnoir des élèves en six marches ; deux requêtes, chiffres gardés 10 minutes par filtre. */
export class AarrrQuery implements AarrrReadPort {
  static readonly STEPS = STEPS
  readonly #cache: Cache

  constructor({ cache = processCache }: { cache?: Cache } = {}) {
    this.#cache = cache
  }

  funnel({ from, to, schoolId = null, classroomId = null }: AarrrFilters): Promise<AarrrFunnelStep[]> {
    return Sql.cached(this.#cache, ["funnel", from, to, schoolId, classroomId], () => readFunnel({ from, to, schoolId, classroomId }))
  }
}

async function readFunnel(filters: Filters): Promise<AarrrFunnelStep[]> {
  const edge = await visitsAndFirsts(filters)
  const cohort = await cohortCounts(filters)
  return STEPS.map((step) => {
    const first = edge[`first_${step}`]
    const count = step === "visits" ? edge.visits : (cohort?.get(step) ?? null)
    return { step, count, since: first !== null && first > filters.from ? first : null }
  })
}

type EdgeRow = { visits: number | null } & Record<`first_${AarrrStep}`, CalendarDate | null>

/** Une visite n'a pas d'établissement : avec ce filtre, elle n'est pas mesurée. */
async function visitsAndFirsts({ from, to, schoolId }: Filters): Promise<EdgeRow> {
  const firsts = STEPS.map(
    (step) => sql`(SELECT MIN(occurred_on) FROM analytics_events WHERE name = ${FIRST_EVENT[step]}) AS ${sql.id(`first_${step}`)}`,
  )
  const counts = schoolId === null ? sql`WITH ${Sql.countsCte({ names: ["visit_landed"], from, to })}` : sql``
  const visits = schoolId === null ? sql`(SELECT SUM(events)::bigint FROM c)` : sql`NULL::bigint`
  const [row] = await Sql.rows(sql<EdgeRow>`${counts} SELECT ${visits} AS visits, ${sql.join(firsts)}`)
  if (!row) throw new Error("entonnoir : ligne des visites absente")
  return row
}

/** Les élèves inscrits dans la période, puis ce qu'ils ont fait ensuite (n'importe quand) ; null sans inscrit. Un SELECT par marche. */
async function cohortCounts({ from, to, schoolId, classroomId }: Filters): Promise<Map<string, number> | null> {
  const selects = Object.entries(REACHED).map(
    ([step, reached]) => sql`SELECT ${sql.lit(step)} AS step, COUNT(*) AS n FROM s WHERE ${reached}`,
  )
  const rows = await Sql.rows(
    sql<{ step: string; n: number }>`
      WITH ${StudentFacts.cte({ from, to, schoolId, classroomId, as: "s" })} ${sql.join(selects, sql` UNION ALL `)}`,
  )
  const counts = new Map(rows.map((row) => [row.step, row.n]))
  return counts.get("signups") ? counts : null
}
