import { db, sql } from "@lnclass/db"
import { LatencyHistogram } from "@lnclass/domain/health/entities/latency-histogram"
import type { OverviewFacts } from "@lnclass/domain/health/ports/overview-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { type Cache, processCache } from "../../analytics/queries/cache.ts"
import { HISTOGRAM_COLUMNS } from "../sample-store.ts"

const CACHE_TTL_MS = 5 * 60_000
/** Le nom de la classe Rails : la clé des mesures déjà en base, à garder par la tâche qui la remplace. */
const ROLLUP_JOB = "Analytics::RollupDailyCountsJob"

type KeptFacts = Omit<OverviewFacts, "screens"> & { screens: { key: string; counts: number[] }[] }
type RequestRow = { key: string; count: number; failures: number; counts: number[] }

/** Les clés de mesure des routes qui répondent en GET, inscrites au démarrage par le serveur HTTP : la clé ne porte pas la méthode. */
export const servedInGet = new Set<string>()

/** Lit les mesures de santé de l'écran « Support et santé » ; lecture seule, gardée 5 minutes, aucune donnée personnelle. */
export class Overview {
  readonly #cache: Cache
  readonly #served: ReadonlySet<string>

  constructor({ cache = processCache, served = servedInGet }: { cache?: Cache; served?: ReadonlySet<string> } = {}) {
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

/** Les tâches en échec qui attendent, par classe (une tâche relancée ou écartée disparaît de la table). */
async function failedJobs(): Promise<OverviewFacts["failedJobs"]> {
  return db()
    .selectFrom("solid_queue_failed_executions as f")
    .innerJoin("solid_queue_jobs as j", "j.id", "f.job_id")
    .groupBy("j.class_name")
    .select(({ fn }) => ["j.class_name as className", fn.countAll<number>().as("count")])
    .execute()
}

async function pushByStatus(since: Date): Promise<Record<string, number>> {
  const rows = await db()
    .selectFrom("push_deliveries")
    .where("sent_at", ">=", since)
    .groupBy("status")
    .select(({ fn }) => ["status", fn.countAll<number>().as("count")])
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
