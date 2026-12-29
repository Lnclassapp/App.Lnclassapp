import { db, sql } from "@lnclass/db"
import { LatencyHistogram } from "@lnclass/domain/health/entities/latency-histogram"
import type { OverviewFacts } from "@lnclass/domain/health/ports/overview-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { GET_ACTIONS } from "#server/http/rails-routes.ts"
import { JOBS_SCHEMA, railsClass } from "#server/jobs/job-class.ts"
import { type Cache, processCache } from "../../analytics/queries/cache.ts"
import { notificationCount } from "../../communication/queries/notification-count.ts"
import { HISTOGRAM_COLUMNS } from "../sample-store.ts"

const CACHE_TTL_MS = 5 * 60_000
/** Le nom de la classe Rails : la clé des mesures déjà en base, à garder par la tâche qui la remplace. */
const ROLLUP_JOB = "Analytics::RollupDailyCountsJob"

type KeptFacts = Omit<OverviewFacts, "screens"> & { screens: { key: string; counts: number[] }[] }
type RequestRow = { key: string; count: number; failures: number; counts: number[] }

/** Lit les mesures de santé de l'écran « Support et santé » ; lecture seule, gardée 5 minutes, aucune donnée personnelle. */
export class Overview {
  readonly #cache: Cache
  readonly #served: ReadonlySet<string>

  constructor({ cache = processCache, served = GET_ACTIONS }: { cache?: Cache; served?: ReadonlySet<string> } = {}) {
    this.#cache = cache
    this.#served = served
  }

  /** since : début de la fenêtre (une heure pleine). Les histogrammes, qu'on peut remplir, se reconstruisent à chaque lecture. */
  async call({ since }: { since: Date }): Promise<OverviewFacts> {
    const key = ["health", "overview", Math.floor(since.getTime() / 1000)]
    const facts = await this.#cache.fetch(key, CACHE_TTL_MS, () => this.#read(since))
    return { ...facts, screens: facts.screens.map(({ key, counts }) => ({ key, histogram: LatencyHistogram.fromCounts(counts) })) }
  }

  async #read(since: Date): Promise<KeptFacts> {
    const requests = await requestRows(since)
    const failures = await rollupFailures(since)
    return {
      firstSampleAt: await firstSampleAt(),
      screens: requests.filter((row) => this.#served.has(row.key)).map(({ key, counts }) => ({ key, counts })),
      requests: requests.reduce((sum, row) => sum + row.count, 0),
      serverErrors: requests.reduce((sum, row) => sum + row.failures, 0),
      failedJobs: await failedJobs(),
      push: await pushByStatus(since),
      nightlyDay: await nightlyDay(),
      nightlyRunFailed: failures === null ? null : failures > 0,
    }
  }
}

/** Une ligne par route nommée : les durées additionnées sur la fenêtre (l'index (kind, hour) borne la lecture). */
async function requestRows(since: Date): Promise<RequestRow[]> {
  const sums = HISTOGRAM_COLUMNS.map((name) => sql`SUM(${sql.ref(name)})::bigint`)
  const { rows } = await sql<RequestRow>`
    SELECT key, SUM(count)::bigint AS count, SUM(failures)::bigint AS failures, ARRAY[${sql.join(sums)}] AS counts
    FROM health_samples WHERE kind = 'request' AND hour >= ${since} GROUP BY key`.execute(db())
  return rows
}

/** Les échecs de la dernière heure où le cumul nocturne a tourné dans la fenêtre. */
async function rollupFailures(since: Date): Promise<number | null> {
  const row = await db()
    .selectFrom("health_samples")
    .where("kind", "=", "job")
    .where("key", "=", ROLLUP_JOB)
    .where("hour", ">=", since)
    .orderBy("hour", "desc")
    .limit(1)
    .select("failures")
    .executeTakeFirst()
  return row?.failures ?? null
}

async function firstSampleAt(): Promise<Date | null> {
  const { first } = await db()
    .selectFrom("health_samples")
    .select(({ fn }) => fn.min("hour").as("first"))
    .executeTakeFirstOrThrow()
  return first
}

/** Les tâches en échec par classe : celles de Rails qui attendent dans Mission Control, puis celles de Node. */
async function failedJobs(): Promise<OverviewFacts["failedJobs"]> {
  const inRails = await db()
    .selectFrom("solid_queue_failed_executions as f")
    .innerJoin("solid_queue_jobs as j", "j.id", "f.job_id")
    .groupBy("j.class_name")
    .select(({ fn }) => ["j.class_name as className", fn.countAll<number>().as("count")])
    .execute()
  const counts = new Map(inRails.map(({ className, count }) => [className, count]))
  for (const { name, count } of await failedInNode()) counts.set(railsClass(name), (counts.get(railsClass(name)) ?? 0) + count)
  return [...counts].map(([className, count]) => ({ className, count }))
}

/** pg-boss garde ses échecs sept jours ; sa table n'existe pas tant qu'aucune tâche de Node n'a démarré. */
async function failedInNode(): Promise<{ name: string; count: number }[]> {
  const table = `${JOBS_SCHEMA}.job`
  const { rows: found } = await sql<{ isThere: boolean }>`SELECT to_regclass(${table}) IS NOT NULL AS "isThere"`.execute(db())
  if (!found[0]?.isThere) return []
  const { rows } = await sql<{ name: string; count: number }>`
    SELECT name, COUNT(*) AS count FROM ${sql.table(table)} WHERE state = 'failed' GROUP BY name`.execute(db())
  return rows
}

async function pushByStatus(since: Date): Promise<Record<string, number>> {
  const rows = await db()
    .selectFrom("push_deliveries")
    .where("sent_at", ">=", since)
    .groupBy("status")
    .select(["status", notificationCount().as("count")])
    .execute()
  return Object.fromEntries(rows.map((row) => [row.status, row.count]))
}

async function nightlyDay(): Promise<CalendarDate | null> {
  const { last } = await db()
    .selectFrom("analytics_daily_counts")
    .select(({ fn }) => fn.max("day").as("last"))
    .executeTakeFirstOrThrow()
  return last
}
