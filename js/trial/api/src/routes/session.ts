import { Hono } from "hono"
import { z } from "zod"
import { ATTEMPT_WINDOW_MS, type SignInDeps, signIn } from "../domain/sign-in.ts"
import { clientIp, type Env, failure, limitBody, readJson } from "./context.ts"
import type { SessionCookie } from "./session-cookie.ts"

const SignInBody = z.object({ contact: z.string().max(100), pin: z.string().max(100) })
const MAX_BODY_BYTES = 2 * 1024

export type SessionDeps = SignInDeps & {
  trustProxy: boolean
  cookie: SessionCookie
  revokeSession(token: string, now: Date): Promise<void>
}

export function sessionRoutes(deps: SessionDeps) {
  const { cookie, clock, revokeSession } = deps
  return new Hono<Env>()
    .post("/", limitBody(MAX_BODY_BYTES), async (c) => {
      const body = SignInBody.safeParse(await readJson(c))
      if (!body.success) return failure(c, 422, "invalid")
      const result = await signIn(deps, { ...body.data, ip: clientIp(c, deps.trustProxy) })
      if (result.state === "rate_limited") {
        c.header("Retry-After", String(ATTEMPT_WINDOW_MS / 1000))
        return failure(c, 429, "rate_limited")
      }
      if (result.state === "invalid") return failure(c, 401, "invalid")
      // Téléphone partagé : la session du précédent n'a plus de cookie, elle ne doit pas rester ouverte.
      const previous = cookie.read(c)
      if (previous !== null) await revokeSession(previous, clock())
      cookie.give(c, result.token)
      return c.json({ student: result.student })
    })
    .delete("/", async (c) => {
      // Sans session, la réponse est la même : se déconnecter deux fois n'est pas une erreur.
      const token = cookie.read(c)
      if (token !== null) await revokeSession(token, clock())
      cookie.clear(c)
      return c.body(null, 204)
    })
}
