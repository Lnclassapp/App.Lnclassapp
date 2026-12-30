import { AsyncLocalStorage } from "node:async_hooks"
import handler, { createServerEntry } from "@tanstack/react-start/server-entry"
import { CLEAR_FLASH, readCookie, readFlash } from "./lib/flash.ts"
import { renderMath } from "./lib/math.ts"
import { bindServerRequest, type ServerRequest, wholeAddress } from "./lib/server-request.ts"

type PageContext = Pick<ServerRequest, "nonce" | "apiFetch">

const visits = new AsyncLocalStorage<ServerRequest>()
bindServerRequest(() => visits.getStore())

/** Rend une page : le statut vient de l'API (403, 404…), ses cookies suivent, le message d'une redirection est lu une fois. */
export async function handlePage(request: Request, { nonce, apiFetch }: PageContext): Promise<Response> {
  const url = new URL(request.url)
  const cookies = request.headers.get("cookie")
  const theme = readCookie(cookies, "theme")
  const visit: ServerRequest = {
    apiFetch,
    nonce,
    url: `${url.pathname}${url.search}`,
    theme: theme === "light" || theme === "dark" ? theme : null,
    flash: readFlash(cookies),
    status: 200,
    setCookies: [],
    renderMath,
  }
  const response = await visits.run(visit, () => handler.fetch(request))
  const headers = new Headers(response.headers)
  const isRedirect = response.status >= 300 && response.status < 400
  // Turbo, d'une page de Rails restée ouverte, lit la page puis la recharge : le message attend cette seconde lecture.
  const isReread = (request.headers.get("accept") ?? "").includes("text/vnd.turbo-stream.html")
  if (visit.flash.length > 0 && !isRedirect && !isReread) headers.append("Set-Cookie", CLEAR_FLASH)
  for (const cookie of visit.setCookies) headers.append("Set-Cookie", cookie)
  const status = isRedirect || visit.status === 200 ? response.status : visit.status
  return new Response(response.body, { status, headers })
}

/** `pnpm dev` : Vite rend les pages, l'API tourne à part, et aucune consigne de sécurité ne demande de nonce. */
const developmentContext = (request: Request): PageContext => ({
  nonce: "",
  apiFetch: async (path, init) => {
    const headers = new Headers(init?.headers)
    headers.set("cookie", request.headers.get("cookie") ?? "")
    return fetch(`${process.env.API_URL ?? "http://127.0.0.1:4100"}${path}`, { ...init, headers })
  },
})

const entry = createServerEntry({
  fetch(request, options) {
    const given = (options as { context?: PageContext } | undefined)?.context
    if (given) return handlePage(request, given)
    if (!import.meta.env.DEV) throw new Error("handlePage attend { nonce, apiFetch }")
    return handlePage(request, developmentContext(request))
  },
})

/**
 * Ce que charge `src/server/main.ts` : `fetch(request, { context: { nonce, apiFetch } })`.
 * L'adresse est relue avant TanStack Start, qui refuse sinon un « % » seul (400).
 */
export default { fetch: ((request, options) => entry.fetch(wholeAddress(request), options)) satisfies typeof entry.fetch }
