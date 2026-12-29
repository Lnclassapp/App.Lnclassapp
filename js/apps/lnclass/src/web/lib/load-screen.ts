import { redirect } from "@tanstack/react-router"
import { callApi, errorsOf, flashOf, hasFailed, isExternal, redirectOf, ScreenError } from "./api.ts"
import { flashCookie } from "./flash.ts"
import { SIGN_IN_PATH } from "./paths.ts"
import { rememberServed } from "./served.ts"
import { serverRequest } from "./server-request.ts"
import { holdFlash } from "./toasts.ts"

type LoadOptions = {
  signal?: AbortSignal
  /** L'adresse rend une page avec ses `errors` (ou `failed: true`) quand elle refuse : elle s'affiche, au statut du refus. */
  keepRefusals?: boolean
}

/**
 * Le modèle d'un écran, pour le `loader` de son adresse : `loader: () => loadScreen<ProfileModel>("/profile")`.
 * Suit la redirection décidée par le serveur (avec son message) ; un refus affiche la page d'erreur de Rails, au bon statut.
 */
export async function loadScreen<T>(path: string, options: LoadOptions = {}): Promise<T> {
  const { keepRefusals = false, ...init } = options
  const { ok, status, body, savedAt } = await callApi(path, init)
  if (!serverRequest()) rememberServed(path, savedAt)
  const target = redirectOf(body) ?? (status === 401 ? SIGN_IN_PATH : null)
  if (target !== null) throw follow(target, body)
  if (ok) return body as T
  const error = refused(status)
  if (keepRefusals && (errorsOf(body) || hasFailed(body))) return body as T
  throw error
}

/**
 * L'adresse d'un écran avec sa recherche, telle que la personne la voit : `loadScreen(pathOf(location))`.
 * Le routeur décode les espaces ; laissés tels quels, `fetch` les retire à la fin : `/courses/maths%20` rendrait `/courses/maths`.
 */
export const pathOf = ({ pathname, searchStr }: { pathname: string; searchStr: string }): string =>
  pathname.replace(/[\s\p{Cc}]/gu, encodeURIComponent) + searchStr

function follow(href: string, body: unknown) {
  const flash = flashOf(body)
  if (serverRequest()) return redirect({ href, statusCode: 302, headers: flash ? { "Set-Cookie": flashCookie(flash) } : {} })
  return redirect({ href, reloadDocument: isExternal(href), ...(flash && { state: { flash: holdFlash(flash) } }) })
}

function refused(status: number): ScreenError {
  const server = serverRequest()
  if (server) server.status = status
  return new ScreenError(status)
}
