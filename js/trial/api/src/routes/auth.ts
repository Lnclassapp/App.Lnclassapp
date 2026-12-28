import type { Student } from "@lnclass/trial-contract"
import type { MiddlewareHandler } from "hono"
import type { Clock } from "../domain/ports.ts"
import { type Env, failure } from "./context.ts"
import type { SessionCookie } from "./session-cookie.ts"

export type SessionReader = { studentFor(token: string, now: Date): Promise<Student | null> }

export const requireStudent =
  (cookie: SessionCookie, sessions: SessionReader, clock: Clock): MiddlewareHandler<Env> =>
  async (c, next) => {
    const token = cookie.read(c)
    const student = token === null ? null : await sessions.studentFor(token, clock())
    if (student === null) return failure(c, 401, "unauthorized")
    c.set("student", student)
    await next()
  }
