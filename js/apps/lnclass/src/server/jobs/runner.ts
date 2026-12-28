import { join } from "node:path"
import { PgBoss } from "pg-boss"
import { config } from "#server/config.ts"
import { describeError, log } from "#server/http/log.ts"
import { scan } from "#server/http/routes.ts"
import { Collector } from "#server/infrastructure/health/collector.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"

const SCHEMA = "lnclass_js_jobs"
const HOUR_SECONDS = 3600

/** Une tâche de fond : `export default defineJob({ … })` dans jobs/<contexte>/<sujet>.job.ts. À rejouer sans dommage. */
export type Job<Payload extends object = object> = {
  /** « communication/deliver_push_notifications » pour Communication::DeliverPushNotificationsJob. */
  readonly name: string
  /** Cinq champs, en UTC ; l'horaire de config/recurring.yml. Sans payload. */
  readonly cron?: string
  /** limits_concurrency to: 1 : jamais deux à la fois, les autres attendent. */
  readonly exclusive?: boolean
  /** Au-delà, la tâche est tenue pour morte et sa place se libère. Une heure par défaut. */
  readonly expireInSeconds?: number
  perform(payload: Payload): Promise<unknown>
}
/** Une fonction déclarée, pas une constante : loadJobs importe ici chaque tâche, qui a besoin d'elle avant la fin de ce module. */
export function defineJob<Payload extends object = Record<string, never>>(job: Job<Payload>): Job<Payload> {
  return job
}

type EnqueueOptions = {
  /** set(wait_until: …). */
  at?: Date
}
export interface JobQueue {
  /** perform_later. false : la file a refusé la tâche, rien ne la fera tourner. Une panne de la base lève. */
  enqueue(name: string, payload?: object, options?: EnqueueOptions): Promise<boolean>
}

/** JOBS_ENABLED absent : Rails garde les tâches, rien n'est mis en file. */
const closedQueue: JobQueue = {
  async enqueue(name) {
    log.warn("job_refused", { job: name, hint: "JOBS_ENABLED" })
    return false
  },
}
let queue: JobQueue = closedQueue

/** Pour les ports de file (ImportQueue, PushPass…). Ne s'inscrit pas dans la transaction ouverte : l'appeler après sa validation. */
export const enqueue: JobQueue["enqueue"] = (name, payload, options) => queue.enqueue(name, payload, options)
/** Pour un test : une InlineQueue, ou un faux ; null referme la file. */
export const setQueue = (next: JobQueue | null): void => {
  queue = next ?? closedQueue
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

/** « crm/briefing » → « Crm::BriefingJob » : le nom sous lequel Rails mesurait déjà la tâche. */
const railsClass = (name: string): string =>
  `${name
    .split("/")
    .map((part) => part.replace(/(?:^|_)(\w)/g, (_, letter: string) => letter.toUpperCase()))
    .join("::")}Job`

/** Joue une tâche, la mesure et signale son échec ; l'erreur repart ensuite vers la file. */
export async function perform(job: Job, payload: object): Promise<void> {
  const started = performance.now()
  let failed = true
  try {
    await job.perform(payload)
    failed = false
  } catch (error) {
    log.error("job_failed", { ...describeError(error), job: job.name })
    errorReporter.report(error, { handled: false, severity: "error", source: "application.active_job" })
    throw error
  } finally {
    const ms = Math.round(performance.now() - started)
    Collector.instance.recordJob({ key: railsClass(job.name), ms, failed })
    if (!failed) log.info("job", { job: job.name, ms })
  }
}

/** Joue chaque tâche tout de suite, dans l'appel : les tests, et eux seuls. Une tâche datée (at) attend dans `scheduled`. */
export class InlineQueue implements JobQueue {
  readonly scheduled: { name: string; payload: object; at: Date }[] = []
  readonly #jobs: Map<string, Job>
  constructor(jobs: readonly Job[]) {
    this.#jobs = new Map(jobs.map((job) => [job.name, job]))
  }

  async enqueue(name: string, payload: object = {}, { at }: EnqueueOptions = {}): Promise<boolean> {
    const job = this.#jobs.get(name)
    if (!job) throw new Error(`tâche inconnue : ${name}`)
    // Le payload fait l'aller-retour en JSON, comme dans la vraie file : une Date y devient un texte.
    const sent = JSON.parse(JSON.stringify(payload)) as object
    if (at) this.scheduled.push({ name, payload: sent, at })
    else await perform(job, sent)
    return true
  }
}

/** pg-boss, dans son propre schéma : aucune table de Rails n'est touchée. */
export async function startJobs(jobs?: readonly Job[]): Promise<{ stop: () => Promise<void> }> {
  const { database, jobs: settings } = config()
  const known = jobs ? checked(jobs.map((job) => [job.name, job])) : await loadJobs()
  const boss = new PgBoss({ connectionString: database.url, schema: SCHEMA, max: 3 })
  boss.on("error", (error) => log.error("jobs", describeError(error)))
  await boss.start()
  for (const job of known) await register(boss, job, settings.concurrency)
  await dropOldSchedules(boss, known)
  setQueue({
    async enqueue(name, payload = {}, { at } = {}) {
      return (await boss.send(name, payload, at ? { startAfter: at } : {})) !== null
    },
  })
  log.info("jobs_started", { count: known.length })
  return {
    async stop() {
      setQueue(null)
      await boss.stop({ graceful: true, timeout: 20_000 })
    },
  }
}

async function register(boss: PgBoss, job: Job, concurrency: number): Promise<void> {
  // Comme Solid Queue ici, un échec n'est jamais rejoué tout seul : la tâche qui veut l'être se remet en file.
  const options = { retryLimit: 0, expireInSeconds: job.expireInSeconds ?? HOUR_SECONDS }
  await boss.createQueue(job.name, { policy: job.exclusive ? "singleton" : "standard", ...options })
  await boss.updateQueue(job.name, options)
  await boss.work<object>(job.name, { batchSize: 1, localConcurrency: job.exclusive ? 1 : concurrency }, async (batch) => {
    for (const { data } of batch) await perform(job, data ?? {})
  })
  if (job.cron) await boss.schedule(job.name, job.cron, {}, { tz: "UTC" })
}

/** Un horaire retiré du code ne doit plus jamais sonner. */
async function dropOldSchedules(boss: PgBoss, jobs: readonly Job[]): Promise<void> {
  const planned = new Set(jobs.filter((job) => job.cron).map((job) => job.name))
  for (const { name } of await boss.getSchedules()) if (!planned.has(name)) await boss.unschedule(name)
}
