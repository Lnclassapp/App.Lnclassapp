// Outils de mesure, montés seulement avec TRIAL_TOOLS=1 : provoquer des coupures et compter les copies reçues.
import { RESPONSE_ALREADY_SENT } from "@hono/node-server/utils/response"
import type { MiddlewareHandler } from "hono"
import { Hono } from "hono"
import { z } from "zod"
import type { Db } from "../infrastructure/database.ts"
import { type Env, failure, limitBody, readJson } from "./context.ts"

/** before : coupé avant tout traitement ; after : la copie est écrite, mais le téléphone ne reçoit pas la réponse. */
const Fault = z.object({
  mode: z.enum(["none", "before", "after", "random"]),
  /** Pour « random » : part des envois coupés, moitié avant, moitié après. */
  rate: z.number().min(0).max(1).default(0.5),
  /** Nombre d'envois visés, puis retour à « none ». Absent : jusqu'au prochain appel. */
  times: z.number().int().min(1).nullable().default(null),
})
type FaultPlan = z.infer<typeof Fault>
type Cut = "none" | "before" | "after"

const NO_FAULT: FaultPlan = { mode: "none", rate: 0.5, times: null }
const NO_STATS = { sends: 0, cut_before: 0, cut_after: 0, already_synced: 0 }

export function trialTools(db: Db, random: () => number) {
  let plan = NO_FAULT
  let stats = { ...NO_STATS }

  function nextCut(): Cut {
    const { mode, rate, times } = plan
    if (mode === "none") return "none"
    if (times !== null) plan = times > 1 ? { ...plan, times: times - 1 } : NO_FAULT
    if (mode !== "random") return mode
    const draw = random()
    if (draw >= rate) return "none"
    return draw < rate / 2 ? "before" : "after"
  }

  const faults: MiddlewareHandler<Env> = async (c, next) => {
    if (c.req.method !== "POST") return next()
    const cut = nextCut()
    stats.sends += 1
    if (cut === "before") {
      stats.cut_before += 1
      c.env.incoming?.socket.destroy()
      return RESPONSE_ALREADY_SENT
    }
    await next()
    stats.already_synced += (c.get("results") ?? []).filter((result) => result.status === "already_synced").length
    if (cut === "after") {
      stats.cut_after += 1
      c.env.incoming?.socket.destroy()
      c.res = RESPONSE_ALREADY_SENT
    }
  }

  const routes = new Hono<Env>()
    .post("/fault", limitBody(1024), async (c) => {
      const body = Fault.safeParse(await readJson(c))
      if (!body.success) return failure(c, 422, "invalid")
      plan = body.data
      return c.json(plan)
    })
    .get("/copies", async (c) => {
      const columns = ["client_copy_id", "student_public_id", "exercise_public_id", "percent", "submitted_at", "received_at"] as const
      const copies = await db.selectFrom("copies").select(columns).orderBy("received_at").orderBy("client_copy_id").execute()
      return c.json({ count: copies.length, copies, stats, fault: plan })
    })
    .post("/clear", async (c) => {
      const deleted = await db.deleteFrom("copies").executeTakeFirst()
      await db.deleteFrom("attempts").execute()
      plan = NO_FAULT
      stats = { ...NO_STATS }
      return c.json({ cleared: Number(deleted.numDeletedRows) })
    })

  return { faults, routes }
}
