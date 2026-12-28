import { gradeCopy } from "@lnclass/grader"
import { Hono } from "hono"
import { compress } from "hono/compress"
import { sql } from "kysely"
import type { Clock, GradeCopy } from "./domain/ports.ts"
import { accountRepository } from "./infrastructure/accounts.ts"
import { attemptLimiter } from "./infrastructure/attempts.ts"
import { catalogRepository } from "./infrastructure/catalog.ts"
import { copyRepository } from "./infrastructure/copies.ts"
import type { Db } from "./infrastructure/database.ts"
import { packSigner } from "./infrastructure/pack-token.ts"
import { reportRepository } from "./infrastructure/reports.ts"
import { sessionRepository } from "./infrastructure/sessions.ts"
import { loadSite } from "./infrastructure/site.ts"
import { describeError, type Log, logToConsole } from "./log.ts"
import { requireStudent } from "./routes/auth.ts"
import { type Env, failure } from "./routes/context.ts"
import { copyRoutes } from "./routes/copies.ts"
import { lessonRoutes } from "./routes/lessons.ts"
import { reportRoutes } from "./routes/reports.ts"
import { sameOriginOnly } from "./routes/same-origin.ts"
import { sessionRoutes } from "./routes/session.ts"
import { sessionCookie } from "./routes/session-cookie.ts"
import { siteRoutes } from "./routes/site.ts"
import { trialTools } from "./routes/trial-tools.ts"
import { contentPolicy, securityHeaders } from "./security-headers.ts"

export type AppOptions = {
  db: Db
  /** 32 caractères au moins, et stable : en changer déconnecte tout le monde et rend illisibles les paquets déjà sur les téléphones. */
  secret: string
  clock?: Clock
  /** Le dossier de la PWA construite. Absent : l'API seule. */
  staticDir?: string | undefined
  /** TRIAL_INSECURE=1 : cookie sans Secure et adresse http, pour les tests sur localhost. */
  insecure?: boolean
  /** À n'allumer que derrière un proxy qui écrit X-Forwarded-For. */
  trustProxy?: boolean
  /** TRIAL_TOOLS=1 : monte /trial/*. */
  tools?: boolean
  sendsPerMinute?: number
  grade?: GradeCopy
  log?: Log
  random?: () => number
}

// Rails en permet 30 : la page Mesures rend ses copies à la suite et serait freinée.
export const SENDS_PER_MINUTE = 120

export function createApp(options: AppOptions): Hono<Env> {
  const { db, secret, staticDir, insecure = false, trustProxy = false, tools = false } = options
  const { grade = gradeCopy, log = logToConsole, clock = () => new Date(), sendsPerMinute = SENDS_PER_MINUTE } = options
  if (secret.length < 32) throw new Error("secret trop court : 32 caractères au moins")
  const secure = !insecure
  const site = staticDir === undefined ? null : loadSite(staticDir)
  const headers = Object.entries(securityHeaders(contentPolicy(site?.inline ?? { scripts: [], styles: [] }), secure))

  const accounts = accountRepository(db)
  const sessions = sessionRepository(db, secret)
  const limiter = attemptLimiter(db, secret)
  const catalog = catalogRepository(db)
  const signer = packSigner(secret)
  const cookie = sessionCookie(secure)

  const app = new Hono<Env>()
  app.onError((error, c) => {
    log({ event: "error", method: c.req.method, path: c.req.path, ...describeError(error) })
    return failure(c, 500, "error")
  })
  app.notFound((c) => failure(c, 404, "not_found"))
  app.use(async (c, next) => {
    const started = performance.now()
    for (const [name, value] of headers) c.header(name, value)
    c.header("Cache-Control", "no-store")
    await next()
    const { method, path } = c.req
    if (path === "/up" && c.res.status === 200) return // Une sonde toutes les 15 secondes noierait le journal.
    log({ event: "request", method, path, status: c.res.status, ms: Math.round(performance.now() - started) })
  })
  app.get("/up", async (c) => {
    try {
      await sql`SELECT 1`.execute(db)
      return c.json({ status: "ok" })
    } catch (error) {
      log({ event: "health_error", ...describeError(error) })
      return failure(c, 503, "database")
    }
  })
  app.get("/robots.txt", (c) => c.text("User-agent: *\nDisallow: /\n"))

  const api = new Hono<Env>()
  if (tools) {
    const { faults, routes } = trialTools(db, options.random ?? Math.random)
    api.use("/offline_copies", faults)
    app.route("/trial", routes)
  }
  api.use(sameOriginOnly(secure))
  // Une leçon et ses formules pèsent dix fois moins compressées : le forfait de l'élève compte.
  api.use(compress())
  const { find: findAccount, checkPin } = accounts
  const { open: openSession, revoke: revokeSession } = sessions
  api.route("/session", sessionRoutes({ limiter, clock, findAccount, checkPin, openSession, revokeSession, trustProxy, cookie }))
  api.use(requireStudent(cookie, sessions, clock))
  api.route("/", lessonRoutes({ catalog, signer, clock }))
  api.route("/", copyRoutes({ signer, exercises: catalog, copies: copyRepository(db), grade, clock, limiter, sendsPerMinute, log }))
  api.route("/", reportRoutes({ save: reportRepository(db).save, limiter, clock }))
  app.route("/api/v1", api)
  if (site !== null) app.route("/", siteRoutes(site))
  return app
}
