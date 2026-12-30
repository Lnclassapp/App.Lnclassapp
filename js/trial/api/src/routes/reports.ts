import type { TrialReport } from "@lnclass/trial-contract"
import { Hono } from "hono"
import type { AttemptLimiter, Clock } from "../domain/ports.ts"
import { type Env, failure, limitBody, readJson } from "./context.ts"
import { readReport } from "./report-input.ts"

const MINUTE_MS = 60 * 1000
export const REPORTS_PER_MINUTE = 10
export const MAX_REPORT_BYTES = 256 * 1024

export type ReportDeps = { save(report: TrialReport, receivedAt: Date): Promise<void>; limiter: AttemptLimiter; clock: Clock }

/** Il faut être connecté, pour qu'un inconnu ne remplisse pas la base ; mais le rapport ne dit pas qui l'a envoyé. */
export function reportRoutes({ save, limiter, clock }: ReportDeps) {
  return new Hono<Env>().post("/reports", limitBody(MAX_REPORT_BYTES), async (c) => {
    if (!(await limiter.hit(`report:${c.get("student").public_id}`, REPORTS_PER_MINUTE, MINUTE_MS, clock()))) {
      c.header("Retry-After", "60")
      return failure(c, 429, "rate_limited")
    }
    const report = readReport(await readJson(c))
    if (report === null) return failure(c, 422, "invalid")
    await save(report, clock())
    return c.body(null, 204)
  })
}
