import { join } from "node:path"
import { db, openPool, sql } from "@lnclass/db"
import { PgBoss } from "pg-boss"
import { config } from "#server/config.ts"
import { describeError, log } from "#server/http/log.ts"
import { scan } from "#server/http/routes.ts"
import { Collector } from "#server/infrastructure/health/collector.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { JOBS_SCHEMA, railsClass } from "./job-class.ts"
import { type EnqueueOptions, type JobQueue, setQueue, slotOf, startOf } from "./queue.ts"

export { enqueue, type JobQueue, setQueue } from "./queue.ts"

const HOUR_SECONDS = 3600
/** Le temps laissé aux tâches en cours à l'arrêt : sous STOP_TIMEOUT_MS (main.ts). */
export const DRAIN_MS = 20_000
/** Connexions des tâches, à part de celles du web : une requête de tâche peut durer 5 minutes, et attendre sa place une minute. */
const POOL = { max: 5, statementTimeoutMs: 300_000, waitMs: 60_000 }
/** Celles de pg-boss lui-même. */
const BOSS_CONNECTIONS = 3

/** Une tâche de fond : `export default defineJob({ … })` dans jobs/<contexte>/<sujet>.job.ts. À rejouer sans dommage. */
export type Job<Payload extends object = object> = {
  /** « communication/deliver_push_notifications » pour Communication::DeliverPushNotificationsJob. */
  readonly name: string
  /** Cinq champs, en UTC ; l'horaire de config/recurring.yml. Sans payload. */
  readonly cron?: string
  /**
   * limits_concurrency to: 1 : jamais deux à la fois, les autres attendent. Avec des groupes (EnqueueOptions.group), c'est vrai dans un
   * même processus ; entre deux processus (un déploiement), seulement par clé : deux clés, ou une clé et l'horaire, qui n'en a pas,
   * peuvent tourner ensemble.
   */
  readonly exclusive?: boolean
  /** Au-delà, la tâche est tenue pour morte et sa place se libère. Une heure par défaut ; 600 au plus si elle est exclusive. */
  readonly expireInSeconds?: number
  perform(payload: Payload): Promise<unknown>
}
/** Une fonction déclarée, pas une constante : loadJobs importe ici chaque tâche, qui a besoin d'elle avant la fin de ce module. */
export function defineJob<Payload extends object = Record<string, never>>(job: Job<Payload>): Job<Payload> {
  return job
}

export async function loadJobs(): Promise<Job[]> {
  const modules = import.meta.env
    ? import.meta.glob<{ default?: unknown }>("./**/*.job.ts", { eager: true })
    : await scan(join(import.meta.dirname), "**/*.job.ts")
  return checked(Object.entries(modules).map(([path, module]) => [path, module.default]))
}

function checked(entries: readonly (readonly [string, unknown])[]): Job[] {
  const byName = new Map<string, Job>()
  for (const [path, job] of entries) {
    if (!isJob(job)) throw new Error(`${path} : export default defineJob({ name, perform }) attendu`)
    if (byName.has(job.name)) throw new Error(`${path} : la tâche ${job.name} existe déjà`)
    byName.set(job.name, job)
  }
  return [...byName.values()]
}
const isJob = (value: unknown): value is Job =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  typeof value.name === "string" &&
  "perform" in value &&
  typeof value.perform === "function"

/** Joue une tâche, la mesure et signale son échec ; l'erreur repart ensuite vers la file. `id` : celui de lnclass_js_jobs.job. */
export async function perform(job: Job, payload: object, id?: string): Promise<void> {
  const started = performance.now()
  let failed = true
  try {
    await job.perform(payload)
    failed = false
  } catch (error) {
    log.error("job_failed", { ...describeError(error), job: job.name, id })
    errorReporter.report(error, { handled: false, severity: "error", source: "application.active_job" })
    throw error
  } finally {
    const ms = Math.round(performance.now() - started)
    Collector.instance.recordJob({ key: railsClass(job.name), ms, failed })
    if (!failed) log.info("job", { job: job.name, ms })
  }
}

/** Joue chaque tâche tout de suite, dans l'appel : les tests, et eux seuls. Une tâche datée ou groupée attend dans `scheduled`. */
export class InlineQueue implements JobQueue {
  readonly scheduled: { name: string; payload: object; at: Date }[] = []
  readonly #jobs: Map<string, Job>
  readonly #slots = new Set<string>()
  constructor(jobs: readonly Job[]) {
    this.#jobs = new Map(jobs.map((job) => [job.name, job]))
  }

  async enqueue(name: string, payload: object = {}, { at, group }: EnqueueOptions = {}): Promise<boolean> {
    const job = this.#jobs.get(name)
    if (!job) throw new Error(`tâche inconnue : ${name}`)
    // Le payload fait l'aller-retour en JSON, comme dans la vraie file : une Date y devient un texte.
    const sent = JSON.parse(JSON.stringify(payload)) as object
    if (group) {
      const slot = JSON.stringify([name, group.key, slotOf(group)])
      if (!this.#slots.has(slot)) this.scheduled.push({ name, payload: sent, at: startOf(group) })
      this.#slots.add(slot)
    } else if (at) this.scheduled.push({ name, payload: sent, at })
    else await perform(job, sent)
    return true
  }
}

type Running = Map<string, Job>
type Worker = { boss: PgBoss; running: Running; pool: ReturnType<typeof openPool>; concurrency: number }
export type Jobs = {
  /** Ne prend plus de tâche et attend celles en cours ; au-delà du délai, chacune repart en file. La mise en file reste ouverte. */
  drain(graceMs?: number): Promise<void>
  /** Vide, puis ferme tout. */
  stop(graceMs?: number): Promise<void>
}

async function schemaExists(): Promise<boolean> {
  const { rows } = await sql<{ found: boolean }>`SELECT to_regnamespace(${JOBS_SCHEMA}) IS NOT NULL AS found`.execute(db())
  return rows[0]?.found === true
}

/** pg-boss, dans son propre schéma : aucune table de Rails n'est touchée. */
export async function startJobs(jobs?: readonly Job[]): Promise<Jobs> {
  const { database, jobs: settings } = config()
  const known = jobs ? checked(jobs.map((job) => [job.name, job])) : await loadJobs()
  const boss = new PgBoss({
    connectionString: database.url,
    schema: JOBS_SCHEMA,
    max: BOSS_CONNECTIONS,
    // En production, deploy/role.sql a créé le schéma, et le rôle du serveur n'a pas le droit d'en créer.
    createSchema: !(await schemaExists()),
    // Un serveur qui ne joue rien ne sonne aucun horaire : ses tâches attendraient, puis doubleraient celles de Rails.
    schedule: settings.concurrency > 0,
  })
  boss.on("error", (error) => log.error("jobs", describeError(error)))
  await boss.start()
  const pool = openPool(database.url, { ...POOL, onLost: (error) => log.error("database_connection_lost", describeError(error)) })
  const running: Running = new Map()
  for (const job of known) await register({ boss, running, pool, concurrency: settings.concurrency }, job)
  await dropOldSchedules(boss, known)
  setQueue({
    async enqueue(name, payload = {}, { at, group, priority = 0 } = {}) {
      if (group) {
        // null : la tâche du créneau attend déjà, elle verra cette écriture aussi.
        await boss.send(name, payload, {
          priority,
          singletonKey: group.key,
          singletonSeconds: group.seconds,
          startAfter: startOf(group),
        })
        return true
      }
      return (await boss.send(name, payload, { priority, ...(at && { startAfter: at }) })) !== null
    },
  })
  log.info("jobs_started", { count: known.length })

  let drained: Promise<void> | null = null
  const drain = (graceMs = DRAIN_MS): Promise<void> => {
    drained ??= boss.stop({ graceful: true, timeout: graceMs, close: false }).then(async () => {
      for (const [id, job] of running) await requeue(boss, id, job)
    })
    return drained
  }
  return {
    drain,
    async stop(graceMs) {
      await drain(graceMs)
      setQueue(null)
      await boss.stop()
      // Une tâche interrompue tient encore sa connexion : l'attendre bloquerait l'arrêt. Le processus finit juste après.
      const closed = pool.close()
      if (running.size === 0) await closed
    },
  }
}

/** Comme Solid Queue à l'arrêt : la tâche interrompue repart, une fois, au démarrage suivant. pg-boss vient de la noter en échec. */
async function requeue(boss: PgBoss, id: string, { name }: Job): Promise<void> {
  let requeued = false
  try {
    await boss.retry(name, id)
    requeued = (await boss.findJobs(name, { id }))[0]?.state === "retry"
  } catch (error) {
    log.error("jobs", { ...describeError(error), job: name, id })
  }
  log.error("job_interrupted", { job: name, id, requeued })
  errorReporter.report(new Error(`tâche interrompue par l'arrêt : ${name}`), {
    handled: false,
    severity: "error",
    source: "application.active_job",
  })
}

async function register({ boss, running, pool, concurrency }: Worker, job: Job): Promise<void> {
  // Comme Solid Queue ici, un échec n'est jamais rejoué tout seul : la tâche qui veut l'être se remet en file.
  const expireInSeconds = job.expireInSeconds ?? HOUR_SECONDS
  const options = { retryLimit: 0, expireInSeconds }
  await boss.createQueue(job.name, { policy: job.exclusive ? "singleton" : "standard", ...options })
  await boss.updateQueue(job.name, options)
  // JOB_CONCURRENCY=0 : ce serveur met en file et ne joue rien.
  if (concurrency > 0)
    await boss.work<object>(job.name, { batchSize: 1, localConcurrency: job.exclusive ? 1 : concurrency }, async (batch) => {
      for (const { id, data } of batch) {
        running.set(id, job)
        // Trop longue, pg-boss la note en échec sans rien dire et sans l'arrêter.
        const late = setTimeout(() => log.error("job_expired", { job: job.name, id, seconds: expireInSeconds }), expireInSeconds * 1000)
        late.unref()
        await pool
          .use(() => perform(job, data ?? {}, id))
          .finally(() => {
            clearTimeout(late)
            running.delete(id)
          })
      }
    })
  if (job.cron) await boss.schedule(job.name, job.cron, {}, { tz: "UTC" })
}

/** Un horaire retiré du code ne doit plus jamais sonner. */
async function dropOldSchedules(boss: PgBoss, jobs: readonly Job[]): Promise<void> {
  const planned = new Set(jobs.filter((job) => job.cron).map((job) => job.name))
  for (const { name } of await boss.getSchedules()) if (!planned.has(name)) await boss.unschedule(name)
}
