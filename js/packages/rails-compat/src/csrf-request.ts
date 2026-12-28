import { readCsrfSecret, verifyCsrfToken } from "./csrf.ts"
import type { RailsSession } from "./session.ts"

export type ProtectedRequest = {
  /** Méthode réelle, « _method » appliqué. */
  method: string
  /** Chemin sans la chaîne de requête, tel que reçu. */
  path: string
  /** Adresse publique du site, sans « / » final : https://exemple.test */
  baseUrl: string
  /** En-tête Origin, s'il est là. */
  origin: string | undefined
  /** Champ authenticity_token du formulaire. */
  formToken: unknown
  /** En-tête X-CSRF-Token. */
  headerToken: unknown
}

/** Sans en-tête Origin, on accepte (vieux navigateurs) ; « null » ou un autre site, jamais. */
export const originAllowed = (origin: string | undefined, baseUrl: string): boolean => origin === undefined || origin === baseUrl

/** protect_from_forgery de Rails 8.1. Faux : répondre 422, sans rien exécuter. */
export const verifiedRequest = (session: RailsSession | null, request: ProtectedRequest): boolean => {
  if (request.method === "GET" || request.method === "HEAD") return true
  if (!originAllowed(request.origin, request.baseUrl)) return false
  const secret = session && readCsrfSecret(session)
  return secret !== null && [request.formToken, request.headerToken].some((token) => verifyCsrfToken(secret, token, request))
}
