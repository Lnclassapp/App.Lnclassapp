import { newSession, verifiedRequest } from "@lnclass/rails-compat"
import type { MiddlewareHandler } from "hono"
import { t } from "#i18n/server.ts"
import { type Flash, flashCookie } from "#web/lib/flash.ts"
import { terminateSession } from "./authentication.ts"
import { DEFAULT_BODY_BYTES, limitBody, mediaType } from "./body.ts"
import { baseUrl } from "./client.ts"
import type { AppContext, AppEnv, Router } from "./env.ts"
import { refuse } from "./error-pages.ts"
import { isApi } from "./responses.ts"

/**
 * Les pages de Rails encore ouvertes le jour de la bascule (feuille de route, lot 9), à leurs adresses sans /api. forgeryProtection a
 * déjà exigé la même origine ; ici, le jeton CSRF de Rails, que ces pages portent.
 */
const FORMS = new Set(["application/x-www-form-urlencoded", "multipart/form-data"])
/** Le corps est celui d'un formulaire de Rails : la route le lit avec readFormEntries. */
export const isRailsForm = (c: AppContext): boolean => !isApi(c) && FORMS.has(mediaType(c))
const WRITES = ["POST", "PUT", "PATCH", "DELETE"]
const OUTDATED = "Lnclass a été mis à jour. Rien n'a été enregistré : merci de recommencer."

const hasRailsToken = (c: AppContext, method: string, formToken?: unknown): boolean =>
  verifiedRequest(
    { ...newSession(), _csrf_token: c.var.cookies.session.get("_csrf_token") },
    {
      method,
      path: c.req.path,
      baseUrl: baseUrl(c),
      origin: c.req.header("origin"),
      formToken,
      headerToken: c.req.header("x-csrf-token"),
    },
  )

/**
 * À poser sur une écriture que les scripts de Rails envoient en JSON : elle répond aussi sans /api.
 * `token: false` : comme en Rails, là où le programme d'arrière-plan écrit sans page ouverte, donc sans jeton.
 * `form: true` : le script envoie les champs d'un formulaire. Un jeton refusé y répond 401 et non 422 : la copie d'une séance prend
 * un 422 pour un refus définitif et abandonne son brouillon ; tout autre échec le laisse sur l'appareil.
 */
export const fromRailsScripts = ({ token = true, form = false } = {}): MiddlewareHandler<AppEnv> => {
  const handler: MiddlewareHandler<AppEnv> = async (c, next) => {
    if (isApi(c)) return next()
    if (form ? !isRailsForm(c) : !isJson(c)) return refuse(c, 415, "unsupported_media_type")
    return token && !hasRailsToken(c, c.req.method) ? refuse(c, form ? 401 : 422, "invalid_authenticity") : next()
  }
  scripts.add(handler)
  return handler
}
const scripts = new WeakSet<object>()
export const isForRailsScripts = (handler: object): boolean => scripts.has(handler)
const isJson = (c: AppContext): boolean => ["", "application/json"].includes(mediaType(c))

/** Les formulaires de Rails : « Se déconnecter » agit ; tout autre recharge le nouvel écran, sans rien écrire. */
export function answerRailsForms(app: Router): void {
  app.on(["POST", "DELETE"], "/session", limitBody(DEFAULT_BODY_BYTES), signOut)
  app.on(WRITES, "*", outdatedForm)
}

const signOut: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (mediaType(c) !== "application/x-www-form-urlencoded") return next()
  const form = new URLSearchParams(await c.req.text())
  const method = (c.req.method === "POST" && form.get("_method")?.toUpperCase()) || c.req.method
  if (method !== "DELETE" || !hasRailsToken(c, method, form.get("authenticity_token"))) return next()
  await terminateSession(c)
  return seeOther(c, "/", { kind: "notice", message: t("identity.sessions.destroy.signed_out") })
}

const outdatedForm = (c: AppContext): Response | Promise<Response> => {
  if (!FORMS.has(mediaType(c))) return isJson(c) ? c.notFound() : refuse(c, 415, "unsupported_media_type")
  // Un script qui attend une réponse prendrait l'écran rechargé pour un succès : il reçoit un refus, et garde ce qu'il a.
  if (!/\btext\/html\b/.test(c.req.header("accept") ?? "")) return refuse(c, 415, "unsupported_media_type")
  return seeOther(c, openScreen(c), { kind: "info", message: OUTDATED })
}

/** L'écran d'où part le formulaire, s'il est à nous ; sinon l'adresse demandée. « //ailleurs » mènerait à un autre site. */
function openScreen(c: AppContext): string {
  const referer = c.req.header("referer") ?? ""
  const from = URL.canParse(referer) && new URL(referer).origin === baseUrl(c) ? new URL(referer) : new URL(c.req.url)
  return `/${from.pathname.replace(/^\/+/, "")}${from.search}`
}

const seeOther = (c: AppContext, path: string, flash: Flash): Response => {
  c.header("Set-Cookie", flashCookie(flash), { append: true })
  return c.redirect(path, 303)
}
