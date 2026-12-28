import type { Context } from "hono"
import { getCookie, setCookie } from "hono/cookie"

const NAME = "trial"
// Le plus long que Chrome accepte. L'échéance qui compte (30 jours sans visite) est tenue par la base : la repousser ici
// obligerait à renvoyer le cookie, et une réponse lente pourrait remettre celui de l'élève précédent.
const MAX_AGE_SECONDS = 400 * 24 * 3600

/** « __Host- » : le navigateur refuse ce cookie sans HTTPS, ou posé par un autre sous-domaine. */
export function sessionCookie(secure: boolean) {
  const write = (c: Context, value: string, maxAge: number) => {
    const options = { path: "/", httpOnly: true, sameSite: "Lax", maxAge } as const
    setCookie(c, NAME, value, secure ? { ...options, secure: true, prefix: "host" } : options)
  }
  return {
    read(c: Context): string | null {
      const value = secure ? getCookie(c, NAME, "host") : getCookie(c, NAME)
      return value !== undefined && /^[\w-]{43}$/.test(value) ? value : null
    },
    give: (c: Context, token: string) => write(c, token, MAX_AGE_SECONDS),
    clear: (c: Context) => write(c, "", 0),
  }
}
export type SessionCookie = ReturnType<typeof sessionCookie>
