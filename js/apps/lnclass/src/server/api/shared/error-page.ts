import type { Next } from "hono"
import type { AppContext } from "#server/http/env.ts"
import { isApi } from "#server/http/responses.ts"

/**
 * Un fichier introuvable ou refusé dont l'adresse est ouverte dans un navigateur : la suite des routes rend la page
 * « Page introuvable » ou « Accès interdit » de l'application, comme Rails. Une balise <img> ou <audio> garde la réponse d'origine.
 */
export function orErrorPage(c: AppContext, next: Next, response: Response): Response | Promise<void> {
  const isPage = !isApi(c) && /\btext\/html\b/.test(c.req.header("accept") ?? "")
  if (!isPage || (response.status !== 404 && response.status !== 403)) return response
  c.set("refused", response.status === 403)
  return next()
}
