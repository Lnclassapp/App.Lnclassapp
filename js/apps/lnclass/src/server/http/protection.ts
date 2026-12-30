import { safeEqual } from "@lnclass/rails-compat"
import type { MiddlewareHandler } from "hono"
import { config } from "#server/config.ts"
import { mediaType } from "./body.ts"
import { baseUrl, hostname, publicHost } from "./client.ts"
import type { AppContext, AppEnv } from "./env.ts"
import { refuse } from "./error-pages.ts"
import { isApi } from "./responses.ts"

const READ_ONLY = new Set(["GET", "HEAD", "OPTIONS"])
/** Un en-tête à nous : une autre origine ne peut pas l'envoyer sans demande préalable (CORS), que nous n'accordons jamais. */
export const REQUEST_HEADER = "x-lnclass-request"
/** La consigne de Rails pour une réponse ordinaire : relue à chaque visite, dans aucun cache partagé. */
export const REVALIDATE = "max-age=0, private, must-revalidate"

/** Content-Security-Policy de Rails : aucun tiers, et un nonce pour les scripts en ligne. */
export const contentSecurityPolicy = (nonce: string): string =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    `style-src 'self' 'nonce-${nonce}'`,
    // Les attributs style de KaTeX : ils ne lancent aucun code.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ")

/** Les en-têtes de toute réponse ; posés avant le reste, ils valent aussi pour un refus. */
export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  const headers = c.res.headers
  headers.set("Content-Security-Policy", contentSecurityPolicy(c.var.nonce))
  headers.set("X-Frame-Options", "SAMEORIGIN")
  headers.set("X-XSS-Protection", "0")
  headers.set("X-Content-Type-Options", "nosniff")
  headers.set("X-Permitted-Cross-Domain-Policies", "none")
  // Une route peut être plus stricte (« no-referrer » : l'adresse d'une invitation porte son code).
  if (!headers.has("Referrer-Policy")) headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  headers.set("X-Request-Id", c.var.requestId)
  if (!config().local) headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
  // ADR-0074 : seule la production s'indexe, redirections et refus compris.
  if (!config().indexedHosts.includes(hostname(publicHost(c)))) headers.set("X-Robots-Tag", "noindex, nofollow")
}

const allows = (allowed: string, host: string): boolean =>
  allowed.startsWith(".") ? host === allowed.slice(1) || host.endsWith(allowed) : host === allowed.toLowerCase()

/** config.hosts : l'hôte demandé et celui que dit le proxy doivent être les nôtres (DNS rebinding). /up reste ouvert. */
export const hostAuthorization: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { hosts } = config()
  const asked = [c.req.header("host") ?? new URL(c.req.url).host, c.req.header("x-forwarded-host")?.split(/,\s?/).at(-1)]
  const isAllowed = asked.every((host) => !host || hosts.some((allowed) => allows(allowed, hostname(host))))
  if (hosts.length > 0 && !isAllowed && c.req.path !== "/up") return c.json({ error: "blocked_host" }, 403)
  return next()
}

/** ADR-0108 : un environnement de PR demande un mot de passe. Sans mot de passe réglé, tout est refusé, sauf /up. */
export const pullRequestGate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const gate = config().prGate
  if (!gate || c.req.path === "/up") return next()
  if (!hasPassword(c, gate.password)) return c.text("Mot de passe requis.\n", 401, { "WWW-Authenticate": 'Basic realm="Lnclass PR"' })
  await next()
  // Un cache partagé, devant Node, resservirait sans mot de passe ce qu'un visiteur a lu avec.
  const cache = c.res.headers.get("Cache-Control")
  if (cache) c.res.headers.set("Cache-Control", cache.replace(/\bpublic\b/, "private"))
}

function hasPassword(c: AppContext, password: string): boolean {
  const [scheme, encoded] = (c.req.header("authorization") ?? "").split(" ", 2)
  if (password.trim() === "" || scheme?.toLowerCase() !== "basic" || !encoded) return false
  const credentials = Buffer.from(encoded, "base64")
  const colon = credentials.indexOf(":")
  return colon >= 0 && safeEqual(credentials.subarray(colon + 1), password)
}

/**
 * protect_from_forgery. Le cookie part tout seul avec chaque requête : une écriture doit prouver qu'elle vient de nos pages.
 * Le navigateur écrit lui-même Sec-Fetch-Site, sinon Origin, hors de portée d'une page ; un vieux navigateur sans les deux envoie
 * notre en-tête. Refus : 422, comme un jeton CSRF faux en Rails.
 */
export const forgeryProtection: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (READ_ONLY.has(c.req.method)) return next()
  const site = c.req.header("sec-fetch-site")
  const origin = c.req.header("origin")
  const isMarked = c.req.header(REQUEST_HEADER) !== undefined
  const isOurs = site !== undefined ? site === "same-origin" : origin !== undefined ? origin === baseUrl(c) : isMarked
  if (!isOurs) return refuse(c, 422, "invalid_authenticity")
  // Sans /api, une page de Rails restée ouverte : rails-pages.ts exige en plus le jeton de Rails, ou n'écrit rien.
  if (!isApi(c)) return next()
  // Un formulaire HTML peut envoyer du multipart sans script ; du JSON, non. Seul notre code pose l'en-tête.
  const type = mediaType(c)
  const isAccepted = type === "" || type === "application/json" || (type === "multipart/form-data" && isMarked)
  return isAccepted ? next() : refuse(c, 415, "unsupported_media_type")
}

/** secret_response : ni navigateur (bfcache, Retour), ni proxy ne gardent la réponse. À déclarer sur la route, après la garde. */
export const secret = (): MiddlewareHandler<AppEnv> => {
  const handler: MiddlewareHandler<AppEnv> = async (c, next) => {
    markSecret(c)
    await next()
  }
  secrets.add(handler)
  return handler
}
const secrets = new WeakSet<object>()
export const isSecret = (handler: object): boolean => secrets.has(handler)

/**
 * La réponse n'est pas du JSON mais un fichier (image, son, manifeste, CSV) : la route sert aussi à l'adresse de Rails, sans /api,
 * celle que portent déjà les textes enregistrés, les liens et les téléphones installés. GET seulement.
 */
export const alsoAtRailsPath = (): MiddlewareHandler<AppEnv> => {
  const handler: MiddlewareHandler<AppEnv> = (_c, next) => next()
  files.add(handler)
  return handler
}
const files = new WeakSet<object>()
export const isAtRailsPath = (handler: object): boolean => files.has(handler)

/** keep_response_out_of_caches, pour une réponse qui ne devient secrète qu'en cours de route (appareil reconnu). */
export function markSecret(c: AppContext): void {
  c.header("Cache-Control", "no-store")
  c.header("Pragma", "no-cache")
}
