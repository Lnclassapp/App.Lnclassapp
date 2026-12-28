import { existsSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { serve } from "@hono/node-server"
import { closeDatabase, configureDatabase } from "@lnclass/db"
import { createApp } from "./app.ts"
import { config, keys } from "./config.ts"
import { describeError, log } from "./http/log.ts"
import type { PageContext, Pages } from "./http/pages.ts"
import { publicFiles } from "./http/public-files.ts"
import { Collector } from "./infrastructure/health/collector.ts"
import { ErrorCounter } from "./infrastructure/health/error-counter.ts"
import { errorReporter } from "./infrastructure/health/error-reporter.ts"
import { startJobs } from "./jobs/runner.ts"

const FLUSH_SECONDS = 60
/** Au-delà, l'hébergeur tue le processus : mieux vaut couper nous-mêmes, et le dire. */
const STOP_TIMEOUT_MS = 25_000
const BUILD = join(import.meta.dirname, "../../dist")
const CLIENT = join(BUILD, "client")
const PAGES = join(BUILD, "server/server.js")

const settings = config()
keys() // une SECRET_KEY_BASE trop courte arrête le démarrage, pas la première requête

/** Le rendu serveur construit par Vite ; absent, l'API tourne seule. */
async function loadPages(): Promise<Pages | null> {
  if (!existsSync(PAGES)) {
    log.warn("pages_missing", { hint: "pnpm build" })
    return null
  }
  const built = (await import(pathToFileURL(PAGES).href)) as {
    default: { fetch: (request: Request, options: { context: PageContext }) => Promise<Response> }
  }
  return (request, context) => built.default.fetch(request, { context })
}

function warnAboutSettings(): void {
  if (!settings.local && !settings.hosts.some((host) => host === settings.canonicalHost || `.${settings.canonicalHost}`.endsWith(host)))
    log.warn("canonical_host_not_served", { hint: "CANONICAL_HOST n'est pas dans APP_HOSTS : les liens partagés seraient refusés" })
  if (settings.prGate)
    log.warn("pr_environment", {
      hint: settings.prGate.password.trim() ? "fermé par mot de passe" : "PR_ACCESS_PASSWORD manque : tout est refusé",
    })
}

configureDatabase(settings.database.url, {
  max: settings.database.pool,
  onIdleError: (error) => log.error("database_idle", describeError(error)),
})
Collector.configure({ interval: FLUSH_SECONDS, enabled: () => settings.environment !== "test" && !settings.prGate })
errorReporter.subscribe(new ErrorCounter({ collector: Collector.instance }))
warnAboutSettings()

const app = await createApp({ pages: await loadPages(), assets: publicFiles(CLIENT) })
const jobs = settings.jobs.enabled ? await startJobs() : null
const server = serve({ fetch: app.fetch, port: settings.port }, ({ port }) => log.info("started", { port, jobs: jobs !== null }))

let stopping = false
/** Arrêt propre : plus de nouvelle requête, celles en cours finissent, puis les tâches, les mesures et la base. */
async function stop(signal: string): Promise<void> {
  if (stopping) return
  stopping = true
  log.info("stopping", { signal })
  setTimeout(() => {
    log.error("stop_timeout")
    process.exit(1)
  }, STOP_TIMEOUT_MS).unref()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await jobs?.stop()
  Collector.instance.stop()
  await Collector.instance.flush()
  await closeDatabase()
}
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => void stop(signal))
