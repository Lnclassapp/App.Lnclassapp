import { randomBytes } from "node:crypto"
import type { CookieJar } from "./cookies.ts"
import { isObject, type Json, own } from "./json.ts"

export const SESSION_COOKIE = "_app_lnclassapp_session"

/** Le contenu du cookie de session de Rails. Jamais modifié sur place : chaque fonction en rend un nouveau. */
export type RailsSession = { readonly session_id: string; readonly [key: string]: Json }

export const newSession = (): RailsSession => ({ session_id: randomBytes(16).toString("hex") })

/** null si le cookie est absent ou invalide : l'appelant part alors de newSession(), comme Rails. */
export const readSession = (jar: CookieJar, raw: string | undefined, now?: Date): RailsSession | null => {
  const value = jar.readEncrypted(SESSION_COOKIE, raw, now)
  if (!isObject(value)) return null
  const id = own(value, "session_id")
  return typeof id === "string" && /^[0-9a-f]{32}$/.test(id) ? { ...value, session_id: id } : null
}

/** La valeur de Set-Cookie. À poser sans date d'expiration, comme Rails : path=/, HttpOnly, SameSite=Lax, Secure. */
export const writeSession = (jar: CookieJar, session: RailsSession): string => jar.writeEncrypted(SESSION_COOKIE, session)

export const without = (session: RailsSession, key: string): RailsSession => {
  const kept = Object.entries(session).filter(([name]) => name !== key)
  return { ...Object.fromEntries(kept), session_id: session.session_id }
}
