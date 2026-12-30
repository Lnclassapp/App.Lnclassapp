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
import { SERVER_TIMEOUTS } from "./http/timeouts.ts"
import { Collector } from "./infrastructure/health/collector.ts"
import { ErrorCounter } from "./infrastructure/health/error-counter.ts"
import { errorReporter } from "./infrastructure/health/error-reporter.ts"
import { DRAIN_MS, startJobs } from "./jobs/runner.ts"

const FLUSH_SECONDS = 60
/** Mieux vaut couper nous-mêmes, et le dire : l'hébergeur doit donc attendre plus (stop_grace_period: 40s ; Docker n'en laisse que 10). */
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
  if (settings.railsAssets && !existsSync(settings.railsAssets))
    log.warn("rails_assets_missing", { hint: "RAILS_ASSETS_PATH ne mène à aucun dossier : les anciens fichiers de Rails donnent un 404" })
}

configureDatabase(settings.database.url, {
  max: settings.database.pool,
  onLost: (error) => log.error("database_connection_lost", describeError(error)),
})
Collector.configure({ interval: FLUSH_SECONDS, enabled: () => settings.environment !== "test" && !settings.prGate })
errorReporter.subscribe(new ErrorCounter({ collector: Collector.instance }))
warnAboutSettings()

const app = await createApp({ pages: await loadPages(), assets: publicFiles(CLIENT, settings.railsAssets) })
const jobs = settings.jobs.enabled ? await startJobs() : null
const server = serve({ fetch: app.fetch, port: settings.port, serverOptions: SERVER_TIMEOUTS }, ({ port }) =>
  log.info("started", { port, jobs: jobs !== null }),
)

/** Plus de nouvelle requête ; celles en cours finissent, ou sont coupées après le même délai que les tâches. */
async function closeServer(): Promise<void> {
  const cut = setTimeout(() => "closeAllConnections" in server && server.closeAllConnections(), DRAIN_MS)
  // close() ne ferme que les connexions inactives à cet instant : celle qui sert encore, puis que Caddy garde, se ferme ici.
  const sweep = setInterval(() => "closeIdleConnections" in server && server.closeIdleConnections(), 100)
  await new Promise<void>((resolve) => server.close(() => resolve()))
  clearInterval(sweep)
  clearTimeout(cut)
}

let stopping = false
/** Arrêt propre : les requêtes et les tâches en cours finissent ensemble, puis la file, les mesures et la base se ferment. */
async function stop(reason: string, code: number): Promise<void> {
  if (stopping) return
  stopping = true
  log.info("stopping", { signal: reason })
  setTimeout(() => {
    log.error("stop_timeout")
    process.exit(1)
  }, STOP_TIMEOUT_MS).unref()
  await Promise.all([closeServer(), jobs?.drain()])
  await jobs?.stop()
  Collector.instance.stop()
  await Collector.instance.flush()
  await closeDatabase()
  process.exit(code)
}
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => void stop(signal, 0))

/** L'état du processus n'est plus sûr : on le dit, on finit ce qui est en cours, et l'hébergeur relance. */
function crash(event: "uncaught_exception" | "unhandled_rejection", error: unknown): void {
  log.error(event, describeError(error))
  errorReporter.report(error, { handled: false, severity: "error" })
  void stop(event, 1)
}
process.on("uncaughtException", (error) => crash("uncaught_exception", error))
process.on("unhandledRejection", (error) => crash("unhandled_rejection", error))
