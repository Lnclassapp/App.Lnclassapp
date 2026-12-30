import { ACCOUNT_CHANGED, MAX_COPIES_PER_SEND, MAX_SEND_BYTES, type SyncResult } from "@lnclass/trial-contract"
import { Hono } from "hono"
import type { AttemptLimiter } from "../domain/ports.ts"
import { type SyncDeps, syncOfflineCopy } from "../domain/sync-offline-copy.ts"
import type { copyRepository } from "../infrastructure/copies.ts"
import type { Log } from "../log.ts"
import { describeError } from "../log.ts"
import { type Env, failure, limitBody, readJson } from "./context.ts"
import { echoId, readCopy, readEnvelope } from "./copy-input.ts"

const MINUTE_MS = 60 * 1000

export type CopyDeps = SyncDeps & {
  copies: ReturnType<typeof copyRepository>
  limiter: AttemptLimiter
  sendsPerMinute: number
  log: Log
}

export function copyRoutes(deps: CopyDeps) {
  return new Hono<Env>()
    .get("/copies", async (c) => c.json({ copies: await deps.copies.listFor(c.get("student").public_id) }))
    .post("/offline_copies", limitBody(MAX_SEND_BYTES), async (c) => {
      const studentId = c.get("student").public_id
      if (!(await deps.limiter.hit(`send:${studentId}`, deps.sendsPerMinute, MINUTE_MS, deps.clock()))) {
        c.header("Retry-After", "60")
        return failure(c, 429, "rate_limited")
      }
      const envelope = readEnvelope(await readJson(c), MAX_COPIES_PER_SEND)
      if (envelope === null) return failure(c, 422, "invalid")
      if (envelope.student_public_id !== studentId) return failure(c, 409, ACCOUNT_CHANGED)

      const results: SyncResult[] = []
      for (const raw of envelope.copies) results.push(await syncIsolated(deps, studentId, raw))
      c.set("results", results)
      return c.json({ results })
    })
}

// Une erreur sur une copie ne bloque pas le lot : elle est écrite au journal et le téléphone garde la copie pour réessayer.
async function syncIsolated(deps: CopyDeps, studentId: string, raw: Record<string, unknown>): Promise<SyncResult> {
  const client_copy_id = echoId(raw)
  try {
    const input = readCopy(raw)
    if (input === null) return { client_copy_id, status: "rejected", reason: "invalid" }
    return { client_copy_id, ...(await syncOfflineCopy(deps, studentId, input)) }
  } catch (error) {
    deps.log({ event: "copy_error", client_copy_id, ...describeError(error) })
    return { client_copy_id, status: "rejected", reason: "error" }
  }
}
