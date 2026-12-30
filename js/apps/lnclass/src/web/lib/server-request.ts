import type { Flash } from "./flash.ts"
import { wholePath } from "./whole-path.ts"

/** Ce que le rendu serveur sait de la visite. Posé par `entry-server.ts` ; toujours null dans le navigateur. */
export type ServerRequest = {
  /** Appelle l'API dans le même processus, avec les cookies de la personne. */
  apiFetch(path: string, init?: RequestInit): Promise<Response>
  nonce: string
  /** Chemin et recherche de la page demandée. */
  url: string
  theme: "light" | "dark" | null
  flash: Flash[]
  /** Statut final de la page, abaissé par un refus de l'API (403, 404…). */
  status: number
  /** Cookies posés par l'API pendant le rendu, à rendre au navigateur. */
  setCookies: string[]
  renderMath(html: string): string
}

let current: () => ServerRequest | undefined = () => undefined

export function bindServerRequest(read: () => ServerRequest | undefined): void {
  current = read
}

export const serverRequest = (): ServerRequest | null => current() ?? null

/** L'adresse lue par le rendu, la même que celle du navigateur (`wholePath`). */
export function wholeAddress(request: Request): Request {
  const url = new URL(request.url)
  const pathname = wholePath(url)
  if (pathname === url.pathname) return request
  url.pathname = pathname
  return new Request(url, request)
}
