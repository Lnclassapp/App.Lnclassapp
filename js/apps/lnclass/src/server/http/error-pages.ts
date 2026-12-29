import { readFileSync } from "node:fs"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import type { AppContext } from "./env.ts"
import { isApi } from "./responses.ts"

const read = (code: string): string => readFileSync(new URL(`./error-pages/${code}.html`, import.meta.url), "utf8")
/** Les pages d'erreur statiques de Rails (public/*.html) : sans session, sans script, sans ressource externe. */
export const ERROR_PAGES: ReadonlyMap<string, string> = new Map(["400", "404", "422", "500"].map((code) => [code, read(code)]))

/** Une page d'erreur au statut demandé ; un statut sans page prend celle de sa famille. Le nonce ouvre son style à la CSP. */
export function errorPage(c: AppContext, status: ContentfulStatusCode, code = String(status)): Response {
  const page = ERROR_PAGES.get(code) ?? ERROR_PAGES.get(status < 500 ? "400" : "500") ?? ""
  return c.html(page.replace("<style>", `<style nonce="${c.var.nonce}">`), status)
}

/** Un refus d'avant ou d'après les routes : du JSON pour notre code, une page en français pour un navigateur. */
export const refuse = (c: AppContext, status: ContentfulStatusCode, error: string): Response =>
  isApi(c) || /\bjson\b/.test(c.req.header("accept") ?? "") ? c.json({ error }, status) : errorPage(c, status)

/** Toutes les connexions à la base sont prises : à réessayer bientôt, et un proxy ou un robot sait quand. */
const RETRY_SECONDS = 5
export function overloaded(c: AppContext): Response {
  c.header("Retry-After", String(RETRY_SECONDS))
  return refuse(c, 503, "unavailable")
}
