import { randomBytes, randomUUID } from "node:crypto"
import { db, isPoolExhausted, sql } from "@lnclass/db"
import { cookieJar } from "@lnclass/rails-compat"
import { Hono, type MiddlewareHandler } from "hono"
import { compress } from "hono/compress"
import { etag } from "hono/etag"
import { HTTPException } from "hono/http-exception"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { NoResultError } from "kysely"
import pg from "pg"
import { config, keys } from "./config.ts"
import { authentication } from "./http/authentication.ts"
import { tooLarge } from "./http/body.ts"
import { isPrefetch } from "./http/client.ts"
import { Cookies } from "./http/cookies.ts"
import type { AppContext, AppEnv, Router, RoutesFile } from "./http/env.ts"
import { ERROR_PAGES, errorPage, overloaded, refuse } from "./http/error-pages.ts"
import { describeError, log } from "./http/log.ts"
import { keepOfflineData, type Pages, servePage } from "./http/pages.ts"
import { forgeryProtection, hostAuthorization, pullRequestGate, REVALIDATE, securityHeaders } from "./http/protection.ts"
import { answerRailsForms } from "./http/rails-pages.ts"
import { railsAction } from "./http/rails-routes.ts"
import { collectRoutes, loadRouteFiles, mountRoutes } from "./http/routes.ts"
import { Collector } from "./infrastructure/health/collector.ts"
import { errorReporter } from "./infrastructure/health/error-reporter.ts"

type AppOptions = {
  /** Les routes à servir ; par défaut, tous les fichiers *.routes.ts. Un test donne les siennes. */
  routes?: Readonly<Record<string, RoutesFile>>
  /** Le rendu serveur des pages ; sans lui, l'application ne sert que l'API. */
  pages?: Pages | null
  /** Les fichiers publics (main.ts) : servis avant toute lecture de session. */
  assets?: MiddlewareHandler<AppEnv> | null
}

/** L'application HTTP entière. La configuration vient de config() ; la base doit être configurée par l'appelant. */
export async function createApp({ routes, pages = null, assets = null }: AppOptions = {}): Promise<Router> {
  const app: Router = new Hono<AppEnv>()
  app.onError(renderError)
  app.notFound((c) => (c.var.refused ? refuse(c, 403, "forbidden") : refuse(c, 404, "not_found")))

  app.use(observe)
  app.use(compress())
  app.use(securityHeaders)
  app.use(hostAuthorization)
  app.use(pullRequestGate)
  app.get("/up", alive)
  if (assets) app.use(assets)
  app.use(readableAddress)
  app.use(cookies)
  app.use(forgeryProtection)
  app.use(authentication)
  app.use("/api/*", etag())
  app.use("/api/*", keepOfflineData)
  app.use(cacheControl)
  for (const code of ERROR_PAGES.keys()) app.get(`/${code}.html`, (c) => errorPage(c, 200, code))
  mountRoutes(app, collectRoutes(routes ?? (await loadRouteFiles())))
  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404)) // jamais une page
  answerRailsForms(app)
  if (pages) app.get("*", servePage(app, pages))
  return app
}

/** Le contrôle de vie lit la base : sans elle, ce serveur ne peut rien servir, et la bascule de production le refuse. */
const alive: MiddlewareHandler<AppEnv> = async (c) => {
  try {
    await sql`SELECT 1`.execute(db())
    return c.body(null, 200)
  } catch (error) {
    log.error("database_unreachable", describeError(error))
    return c.body(null, 503)
  }
}

/** Identifiant, nonce, journal et mesure de chaque requête. */
const observe: MiddlewareHandler<AppEnv> = async (c, next) => {
  const started = performance.now()
  c.set(
    "requestId",
    c.req
      .header("x-request-id")
      ?.replace(/[^\w\-@]/g, "")
      .slice(0, 255) || randomUUID(),
  )
  c.set("nonce", randomBytes(16).toString("base64"))
  c.set("route", null)
  c.set("actor", null)
  c.set("session", null)
  c.set("refused", false)
  await next()
  // Un appel fait par le rendu d'une page est compté avec elle, comme une seule requête de Rails.
  if (c.env?.page || c.req.path === "/up") return
  const ms = Math.round(performance.now() - started)
  const { status } = c.res
  Collector.instance.recordRequest({ key: measuredAs(c), ms, failed: status >= 500 })
  log.info("request", { id: c.var.requestId, method: c.req.method, route: c.var.route, status, ms })
}

/** « catalog/courses#show » : la page et son API portent la même mesure. Rien pour une adresse inconnue. */
const measuredAs = (c: AppContext): string | null =>
  c.var.route ? railsAction(c.req.method, c.req.path.replace(/^\/api(?=\/)/, "")) : null

/** Rails : « /courses/%ff » et « ?q=%ff » ne sont pas de l'UTF-8 : 400. Un « % » seul reste un texte dans le chemin, pas après « ? ». */
const readableAddress: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { pathname, search } = new URL(c.req.url)
  try {
    if (/%(?![\da-f]{2})/i.test(search)) return refuse(c, 400, "refused")
    for (const [bytes] of `${pathname}${search}`.matchAll(/(?:%[\da-f]{2})+/gi)) decodeURIComponent(bytes)
  } catch (error) {
    if (error instanceof URIError) return refuse(c, 400, "refused")
    throw error
  }
  return next()
}

/** Les cookies de Rails : lus à la demande, écrits à la fin. Une erreur n'en pose aucun. */
const cookies: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("cookies", new Cookies({ jar: cookieJar(keys()), header: c.req.header("cookie"), secure: !config().local }))
  await next()
  if (c.error) return
  for (const cookie of c.var.cookies.headers({ keepSession: isPrefetch(c) })) c.res.headers.append("Set-Cookie", cookie)
}

/** Rails : une réponse sans consigne se revalide à chaque lecture, et ne va dans aucun cache partagé. */
const cacheControl: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", c.req.method === "GET" && c.res.ok ? REVALIDATE : "no-cache")
}

/** character_not_in_repertoire, untranslatable_character. */
const NUL_REFUSED = new Set(["22021", "22P05"])
/** Aucun détail ne sort : le journal et le compteur de santé savent, la réponse non. */
function renderError(error: Error, c: AppContext): Response {
  if (error instanceof HTTPException && error.status === 413) return tooLarge(c)
  if (error instanceof HTTPException) return refuse(c, error.status as ContentfulStatusCode, "refused")
  // executeTakeFirstOrThrow est le find de Rails : une ligne absente répond 404.
  if (error instanceof NoResultError) return refuse(c, 404, "not_found")
  // Un caractère nul dans une requête forgée : PostgreSQL seul le refuse, dans un texte ou un jsonb. Rails répond 500.
  if (error instanceof pg.DatabaseError && NUL_REFUSED.has(error.code ?? "")) return refuse(c, 400, "refused")
  const isFull = isPoolExhausted(error)
  log.error(isFull ? "database_overloaded" : "error", { ...describeError(error), id: c.var.requestId, route: c.var.route })
  errorReporter.report(error, { handled: false, severity: "error", source: "application" })
  if (c.env?.page) c.env.page.crashed = true
  return isFull ? overloaded(c) : refuse(c, 500, "internal")
}
