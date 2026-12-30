import { type Flash, isFlash } from "./flash.ts"
import { SESSION_PATH } from "./paths.ts"
import { SAVED_AT_HEADER } from "./served.ts"
import { serverRequest } from "./server-request.ts"

export type Method = "get" | "post" | "patch" | "put" | "delete"
export type Errors = Readonly<Record<string, readonly string[] | undefined>>

/** Un refus de l'API, ou un réseau coupé (`status: 0`). Le message porte le statut : c'est tout ce qui survit au rendu serveur. */
export class ScreenError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`écran ${status}`)
    this.name = "ScreenError"
    this.status = status
  }
}

export function screenErrorStatus(error: unknown): number {
  const match = error instanceof Error ? /^écran (\d+)$/.exec(error.message) : null
  return match ? Number(match[1]) : 500
}

/** reload : une session vient de s'ouvrir ou de se fermer, le document entier doit repartir du serveur. */
export type ApiReply = {
  status: number
  ok: boolean
  reload: boolean
  body: unknown
  /** Quand elle a été gardée, si elle vient du téléphone. */
  savedAt: string | null
}

/** L'en-tête que le serveur exige d'un envoi : un autre site ne peut pas le poser. */
export const REQUEST_HEADER = "X-Lnclass-Request"

/** Un appel de l'API, au même chemin que l'écran. Réseau coupé : ScreenError 0. */
export async function callApi(
  path: string,
  init: { method?: Method; body?: BodyInit | null; signal?: AbortSignal | null } = {},
): Promise<ApiReply> {
  const method = (init.method ?? "get").toUpperCase()
  const headers = new Headers({ Accept: "application/json" })
  if (typeof init.body === "string") headers.set("Content-Type", "application/json")
  const request = { method, headers, body: init.body ?? null, signal: init.signal ?? null }
  const server = serverRequest()
  const response = server
    ? await server.apiFetch(`/api${path}`, request)
    : await fromBrowser(`/api${path}`, request).catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") throw error
        throw new ScreenError(0)
      })
  if (server) server.setCookies.push(...response.headers.getSetCookie())
  const json = response.headers.get("Content-Type")?.includes("json")
  const reload = response.headers.has("X-Lnclass-Reload")
  return {
    status: response.status,
    ok: response.ok,
    reload,
    body: json ? await response.json() : null,
    savedAt: response.headers.get(SAVED_AT_HEADER),
  }
}

let leaving: (() => Promise<void>) | null = null
/** Ce que le téléphone vide avant que la déconnexion ne parte (hors connexion) ; null : rien. */
export const beforeLogout = (step: (() => Promise<void>) | null): void => {
  leaving = step
}

async function fromBrowser(url: string, request: RequestInit & { headers: Headers }): Promise<Response> {
  if (request.method === "DELETE" && url === `/api${SESSION_PATH}`) await leaving?.()
  if (request.method !== "GET") request.headers.set(REQUEST_HEADER, "1")
  return fetch(url, { ...request, credentials: "same-origin" })
}

const field = (body: unknown, name: string): unknown =>
  typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>)[name] : undefined

export const redirectOf = (body: unknown): string | null => {
  const value = field(body, "redirect")
  return typeof value === "string" ? value : null
}
export const flashOf = (body: unknown): Flash | null => {
  const value = field(body, "flash")
  return isFlash(value) ? value : null
}
/** Une lecture en échec : la page se montre quand même, avec sa phrase à la place des chiffres (cockpit). */
export const hasFailed = (body: unknown): boolean => field(body, "failed") === true
export const errorsOf = (body: unknown): Errors | null => {
  const value = field(body, "errors")
  return typeof value === "object" && value !== null ? (value as Errors) : null
}

/** Un refus dont Rails re-rend aussi le bloc (« déjà archivée ») : la fenêtre se ferme et la page se relit. */
export const isStale = (body: unknown): boolean => field(body, "refresh") === true

/** Une adresse d'un autre site, ou d'une autre application (wa.me, sms:). */
export const isExternal = (href: string): boolean => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href)
