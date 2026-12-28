import { AsyncLocalStorage } from "node:async_hooks"
import { LatencyHistogram } from "@lnclass/domain/health/entities/latency-histogram"
import { type Clock, systemClock } from "@lnclass/domain/shared/clock"
import { errorReporter } from "./error-reporter.ts"
import { SampleStore } from "./sample-store.ts"

export type SampleKind = "request" | "job" | "error"
export type SampleRow = {
  readonly hour: Date
  readonly kind: SampleKind
  readonly key: string
  readonly count: number
  readonly failures: number
  readonly durationMsSum: number
  readonly durationMsMax: number
  readonly histogram: LatencyHistogram
}
type Bucket = { -readonly [K in keyof SampleRow]: SampleRow[K] }
type Measure = { key: string | null; ms: number; failed: boolean }

export type CollectorOptions = {
  store?: Pick<SampleStore, "upsert">
  clock?: Clock
  /** Secondes entre deux écritures ; null : aucune écriture automatique. */
  interval?: number | null
  enabled?: () => boolean
  /** at_exit : le bloc écrit le reste du cumul avant l'arrêt du processus. */
  exitHook?: (block: () => Promise<void>) => void
}

// Ni le point de santé, ni Mission Control, ni Active Storage ne sont des écrans de l'élève.
const IGNORED = ["rails/health#show"]
const IGNORED_PREFIXES = ["mission_control/", "active_storage/"]
const HOUR_MS = 3_600_000

/**
 * Cumule en mémoire les requêtes (par route), tâches et erreurs (par classe) de l'heure ; une écriture groupée par minute.
 * Rien ne touche la base pendant une requête. N'écrit que la clé, les comptes et les durées : jamais une URL, un paramètre ni un message.
 */
export class Collector {
  static readonly MAX_KEY = 120
  static #instance: Collector | null = null

  readonly #store: Pick<SampleStore, "upsert">
  readonly #clock: Clock
  readonly #interval: number | null
  readonly #enabled: () => boolean
  readonly #exitHook: (block: () => Promise<void>) => void
  /** Le contexte du démarrage : une première mesure prise dans une transaction n'y enferme pas les écritures du minuteur. */
  readonly #outside = AsyncLocalStorage.snapshot()
  #buckets = new Map<string, Bucket>()
  #flusher: NodeJS.Timeout | null = null
  #started = false
  #recording = false

  /** Le seul cumul du processus. Éteint tant que le démarrage du serveur n'a pas appelé configure, comme Rails en test. */
  static get instance(): Collector {
    Collector.#instance ??= new Collector({ enabled: () => false })
    return Collector.#instance
  }

  /** À appeler une fois au démarrage, avant la première mesure (Rails : une écriture toutes les 60 s, éteint dans un environnement de PR). */
  static configure(options: CollectorOptions): Collector {
    Collector.#instance?.stop()
    Collector.#instance = new Collector(options)
    return Collector.#instance
  }

  constructor({
    store = new SampleStore(),
    clock = systemClock,
    interval = null,
    enabled = () => true,
    exitHook = (block) => void process.once("beforeExit", () => void block()),
  }: CollectorOptions = {}) {
    this.#store = store
    this.#clock = clock
    this.#interval = interval
    this.#enabled = enabled
    this.#exitHook = exitHook
  }

  /** Le minuteur d'écriture tourne. */
  get isRunning(): boolean {
    return this.#flusher !== null
  }

  recordRequest({ key, ms, failed }: Measure): void {
    if (key !== null && (IGNORED.includes(key) || IGNORED_PREFIXES.some((prefix) => key.startsWith(prefix)))) return
    this.#record("request", key, ms, failed)
  }

  recordJob({ key, ms, failed }: Measure): void {
    this.#record("job", key, ms, failed)
  }

  recordError({ key, unhandled }: { key: string | null; unhandled: boolean }): void {
    this.#record("error", key, null, unhandled)
  }

  /** Rend le cumul et le remet à zéro. */
  drain(): SampleRow[] {
    const rows = [...this.#buckets.values()]
    this.#buckets = new Map()
    return rows
  }

  /** Écrit le cumul et rend le nombre de lignes écrites. Un échec ne casse rien : signalé, le cumul de cette minute est perdu. */
  async flush(): Promise<number> {
    const rows = this.drain()
    if (rows.length === 0) return 0
    try {
      return await this.#store.upsert(rows)
    } catch (error) {
      errorReporter.report(error, { handled: true, severity: "error", source: "health.flush" })
      return 0
    }
  }

  stop(): void {
    if (this.#flusher) clearInterval(this.#flusher)
    this.#flusher = null
  }

  // Garde de réentrance : un signalement fait pendant une mesure repasse par ErrorCounter, qui rappellerait #record sans fin.
  #record(kind: SampleKind, key: string | null, ms: number | null, failed: boolean): void {
    if (this.#recording) return
    this.#recording = true
    try {
      this.#add(kind, key, ms, failed)
    } catch (error) {
      // Une mesure ne casse jamais la requête de l'élève : signalée, perdue.
      errorReporter.report(error, { handled: true, severity: "error", source: "health.record" })
    } finally {
      this.#recording = false
    }
  }

  #add(kind: SampleKind, rawKey: string | null, ms: number | null, failed: boolean): void {
    if (!this.#enabled()) return
    const key = [...(rawKey ?? "").trim()].slice(0, Collector.MAX_KEY).join("")
    if (key === "" || /[?=]/.test(key)) return

    const hour = Math.floor(this.#clock.now().getTime() / HOUR_MS) * HOUR_MS
    if (this.#interval !== null && !this.#started) this.#outside(() => this.#startFlusher())
    const id = `${hour} ${kind} ${key}`
    const bucket = this.#buckets.get(id) ?? {
      hour: new Date(hour),
      kind,
      key,
      count: 0,
      failures: 0,
      durationMsSum: 0,
      durationMsMax: 0,
      histogram: new LatencyHistogram(),
    }
    this.#buckets.set(id, bucket)
    bucket.count += 1
    if (failed) bucket.failures += 1
    if (ms === null) return
    bucket.durationMsSum += ms
    bucket.durationMsMax = Math.max(bucket.durationMsMax, ms)
    bucket.histogram.add(ms)
  }

  /** À la première mesure du processus. Le minuteur ne retient pas l'arrêt du processus. */
  #startFlusher(): void {
    this.#started = true
    this.#flusher = setInterval(() => void this.flush(), (this.#interval ?? 0) * 1000).unref()
    this.#exitHook(async () => {
      this.stop()
      await this.flush()
    })
  }
}
