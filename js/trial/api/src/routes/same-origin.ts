import type { MiddlewareHandler } from "hono"
import { type Env, failure } from "./context.ts"

const READ_ONLY = new Set(["GET", "HEAD", "OPTIONS"])

/**
 * Le cookie part tout seul avec chaque requête : une écriture doit prouver qu'elle vient de nos pages.
 * Les deux en-têtes sont écrits par le navigateur, hors de portée d'une page. Sans aucun des deux : refus.
 */
export const sameOriginOnly =
  (secure: boolean): MiddlewareHandler<Env> =>
  async (c, next) => {
    if (READ_ONLY.has(c.req.method)) return next()
    const origin = c.req.header("origin")
    const site = c.req.header("sec-fetch-site")
    const own = `${secure ? "https" : "http"}://${new URL(c.req.url).host}`
    const isProven = origin !== undefined || site !== undefined
    const isOurs = (origin ?? own) === own && (site ?? "same-origin") === "same-origin"
    return isProven && isOurs ? next() : failure(c, 403, "cross_site")
  }
