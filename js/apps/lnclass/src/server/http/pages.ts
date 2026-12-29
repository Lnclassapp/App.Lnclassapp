import { isWriteFailure } from "@lnclass/db"
import { RecordAppOpenPolicy } from "@lnclass/domain/identity/policies/record-app-open-policy"
import { RecordAppOpen } from "@lnclass/domain/identity/use-cases/record-app-open"
import { systemClock } from "@lnclass/domain/shared/clock"
import { offlineKeyFor } from "@lnclass/rails-compat"
import type { MiddlewareHandler } from "hono"
import { keys } from "#server/config.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { queryParam } from "./body.ts"
import { lnclassApp, userAgent } from "./client.ts"
import type { AppContext, AppEnv, PageVisit, Router } from "./env.ts"
import { errorPage, overloaded } from "./error-pages.ts"
import { arrive, NO_ARRIVAL } from "./growth.ts"
import { describeError, log } from "./log.ts"
import { markSecret } from "./protection.ts"
import { railsAction } from "./rails-routes.ts"
import { takeCacheClearing } from "./visit-session.ts"

/** Ce que reçoit le rendu serveur d'une page (TanStack Start : `fetch(request, { context })`). */
export type PageContext = {
  readonly nonce: string
  /** Appelle l'API dans le même processus : mêmes cookies, même appareil, même droits. Chemin complet, « /api/… ». */
  readonly apiFetch: (path: string, init?: RequestInit) => Promise<Response>
}
export type Pages = (request: Request, context: PageContext) => Response | Promise<Response>

/** keep_offline : les pages qu'un téléphone garde pour les relire sans réseau. */
const KEPT_OFFLINE = new Set([
  "catalog/courses#show",
  "assessment/offline_copies#new",
  "assessment/exercises#show",
  "classroom/student_homes#show",
  "classroom/teacher_homes#show",
])
/** En-têtes de la page qui décrivent son corps ou sa mise en cache : ils ne valent pas pour un appel interne. */
const NOT_FORWARDED = [
  // La réponse est lue dans le même processus : la compresser la rendrait illisible.
  "accept-encoding",
  "content-length",
  "content-type",
  "transfer-encoding",
  "connection",
  "if-none-match",
  "if-modified-since",
  "range",
  "cookie",
]
/** Ce qu'une API décide aussi pour sa page : ni moteur de recherche, ni adresse transmise. */
const HIDING = [
  ["X-Robots-Tag", "noindex, nofollow"],
  ["Referrer-Policy", "no-referrer"],
] as const

/** Une image du blog n'est pas une page d'arrivée, même absente (ArticleImagesController) : ni cookie d'origine, ni visite. */
const NOT_AN_ARRIVAL = "communication/article_images#show"

const isHtmlRequest = (c: AppContext): boolean => /^$|\*\/\*|text\/html|application\/xhtml\+xml/.test(c.req.header("accept") ?? "")

/** Le rendu d'une page que personne ne lira s'arrête : sans lecteur, son flux resterait deux minutes en mémoire. */
const abandon = (page: Response): void => {
  page.body?.cancel().catch((error) => log.warn("page_cancel_failed", describeError(error)))
}

export const servePage =
  (app: Router, pages: Pages): MiddlewareHandler<AppEnv> =>
  async (c) => {
    if (!isHtmlRequest(c)) return c.notFound()
    const action = railsAction(c.req.method, c.req.path)
    c.set("route", action)
    const arrival = action === NOT_AN_ARRIVAL ? NO_ARRIVAL : await arrive(c)
    await recordAppOpen(c)

    const { actor, session } = c.var
    const visit: PageVisit = { actor, session, throttled: arrival.throttled, head: c.req.method === "HEAD" }
    let holdsSecret = false
    const hidden = new Map<string, string>()
    const apiFetch: PageContext["apiFetch"] = async (path, init = {}) => {
      // Le fichier est déjà refusé : le cadre reçoit ce refus, et la page rend « Accès interdit » en 403.
      if (c.var.refused) return Response.json({ error: "forbidden" }, { status: 403 })
      const headers = new Headers(c.req.raw.headers)
      for (const name of NOT_FORWARDED) headers.delete(name)
      for (const [name, value] of new Headers(init.headers)) headers.set(name, value)
      headers.set("cookie", c.var.cookies.requestHeader())
      const response = await app.request(new URL(path, c.req.url).href, { ...init, headers }, { ...c.env, page: visit })
      holdsSecret ||= response.headers.get("cache-control")?.includes("no-store") ?? false
      for (const [name, value] of HIDING) if (response.headers.get(name) === value) hidden.set(name, value)
      return response
    }

    const response = await pages(c.req.raw, { nonce: c.var.nonce, apiFetch })
    // Rails rend la page statique pour une adresse inconnue, une requête mal formée ou une panne ; son écran, pour un refus.
    const { status } = response
    // Une adresse courte sans campagne publiée (« /inconnue ») n'est pas une route non plus : RevisionShortPathConstraint.
    const unknown = !action || (action === "catalog/revision_campaigns#show" && !c.req.path.startsWith("/r/"))
    if ((status === 404 && unknown) || status === 400 || (status === 500 && visit.crashed)) {
      abandon(response)
      return errorPage(c, status)
    }
    if (status === 503 && visit.crashed) {
      abandon(response)
      return overloaded(c)
    }
    // HEAD : la compression jette le corps sans l'arrêter.
    if (visit.head) abandon(response)
    c.res = new Response(visit.head ? null : response.body, response)
    // Une page qui montre une réponse secrète (code, lien d'invitation) ne reste pas non plus dans un cache.
    if (holdsSecret) markSecret(c)
    for (const [name, value] of hidden) c.header(name, value)
    const isHtml = response.headers.get("content-type")?.startsWith("text/html") ?? false
    if (isHtml && !session) c.header("Lnclass-Offline", "forget")
    else if (
      isHtml &&
      response.status === 200 &&
      action &&
      KEPT_OFFLINE.has(action) &&
      !c.res.headers.get("cache-control")?.includes("no-store")
    )
      c.header("Lnclass-Offline", "keep")
    // Après une déconnexion. Jamais « storage », qui effacerait les files hors connexion d'autres comptes.
    if (isHtml && response.ok && c.req.method === "GET" && takeCacheClearing(c)) c.header("Clear-Site-Data", '"cache"')
    if (response.ok) await arrival.landed(action)
    return c.res
  }

/** Une visite dans l'application ne demande que les données de l'écran : elles se gardent comme la page, sous la clé de la personne. */
export const keepOfflineData: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  const { actor } = c.var
  if (!actor || c.env?.page || c.req.method !== "GET" || c.res.status !== 200) return
  const action = railsAction("GET", c.req.path.replace(/^\/api(?=\/)/, ""))
  if (!action || !KEPT_OFFLINE.has(action) || c.res.headers.get("cache-control")?.includes("no-store")) return
  c.header("Lnclass-Offline", "keep")
  c.header("Lnclass-Offline-Key", offlineKeyFor(keys(), actor.userId))
}

/** ADR-0082 : ?source=app (application installée) ou ?source=android (coque Lnclass) date l'ouverture du compte connecté. */
async function recordAppOpen(c: AppContext): Promise<void> {
  const source = queryParam(c, "source")
  const channel = source === "app" ? "pwa" : source === "android" && lnclassApp(userAgent(c)) ? "android" : null
  if (c.req.method !== "GET" || !channel || !c.var.session) return
  await new RecordAppOpen({
    users: new UserRepository(),
    policy: new RecordAppOpenPolicy(),
    clock: systemClock,
    reporter: errorReporter,
    isRecoverable: isWriteFailure,
    eventLog: new EventLogRepository(),
  }).call({ actor: c.var.actor, channel })
}
