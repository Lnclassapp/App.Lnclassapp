import { createHmac, randomBytes } from "node:crypto"
import { decodeBase64Url } from "./base64.ts"
import { safeEqual } from "./digest.ts"
import { own } from "./json.ts"
import type { RailsSession } from "./session.ts"

const SIZE = 32
const GLOBAL = "!real_csrf_token"
const MAX_TOKEN_LENGTH = 88 // 64 octets en base64, « = » compris

/** Le secret de la session (session[:_csrf_token]), décodé. Ne quitte jamais le serveur en clair. */
export type CsrfSecret = Buffer

/** Lit le secret de la session, ou en tire un et le range là où Rails le cherche. À appeler avant de rendre un formulaire. */
export const ensureCsrfSecret = (session: RailsSession): { session: RailsSession; secret: CsrfSecret } => {
  const known = readCsrfSecret(session)
  if (known) return { session, secret: known }
  const secret = randomBytes(SIZE)
  return { session: { ...session, _csrf_token: secret.toString("base64url") }, secret }
}

export const readCsrfSecret = (session: RailsSession): CsrfSecret | null => {
  const stored = own(session, "_csrf_token")
  const secret = typeof stored === "string" && stored.length <= MAX_TOKEN_LENGTH ? decodeBase64Url(stored) : null
  return secret?.length === SIZE ? secret : null
}

/** Le jeton global : <meta name="csrf-token">, en-tête X-CSRF-Token, et tout formulaire. Différent à chaque appel (attaque BREACH). */
export const csrfToken = (secret: CsrfSecret): string => mask(hmac(secret, GLOBAL))

/** Le jeton d'un seul formulaire, comme form_with. currentPath ne sert que si action est relative. */
export const formCsrfToken = (secret: CsrfSecret, form: { action: string; method: string; currentPath?: string }): string =>
  mask(perForm(secret, normalizeActionPath(form.action, form.currentPath ?? "/"), form.method))

/** valid_authenticity_token? de Rails 8.1. path et method sont ceux de la requête reçue, « _method » appliqué. */
export const verifyCsrfToken = (secret: CsrfSecret, token: unknown, request: { path: string; method: string }): boolean => {
  if (typeof token !== "string" || token === "" || token.length > MAX_TOKEN_LENGTH) return false
  const bytes = decodeBase64Url(token)
  if (bytes?.length === SIZE) return safeEqual(bytes, secret) // jeton non masqué, encore admis par Rails
  if (bytes?.length !== 2 * SIZE) return false
  const clear = xor(bytes.subarray(0, SIZE), bytes.subarray(SIZE))
  const accepted = [hmac(secret, GLOBAL), secret, perForm(secret, chompSlash(request.path), request.method)]
  return accepted.map((candidate) => safeEqual(clear, candidate)).includes(true)
}

const hmac = (secret: CsrfSecret, identifier: string): Buffer => createHmac("sha256", secret).update(identifier).digest()
const perForm = (secret: CsrfSecret, path: string, method: string): Buffer => hmac(secret, `${path}#${method.toLowerCase()}`)

const mask = (raw: Buffer): string => {
  const pad = randomBytes(SIZE)
  return Buffer.concat([pad, xor(pad, raw)]).toString("base64url")
}

const xor = (left: Buffer, right: Buffer): Buffer => Buffer.from(left.map((byte, index) => byte ^ (right[index] ?? 0)))

const chompSlash = (path: string): string => (path.endsWith("/") ? path.slice(0, -1) : path)

/** normalize_action_path. Pas de new URL() : elle réécrirait « .. », pas Rails. */
const normalizeActionPath = (action: string, currentPath: string): string => {
  const reference = action.replace(/[?#].*$/s, "")
  const path = reference.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\/[^/]*/i, "")
  const absolute = path !== reference || path.startsWith("/")
  return chompSlash(absolute ? path : `${currentPath}/${path}`.replaceAll("/./", "/"))
}
