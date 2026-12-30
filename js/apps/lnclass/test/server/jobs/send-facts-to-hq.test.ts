import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import type { SendFactsToHqInput } from "@lnclass/domain/analytics/use-cases/send-facts-to-hq"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { config, configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import job from "#server/jobs/analytics/send-facts-to-hq.job.ts"
import { withDatabase } from "../../support/index.ts"

withDatabase()

type Batch = { complete_until: string; facts: { kind: string }[] }
let sent: Batch[] = []
let reached = ""
/** Un faux HQ : il retient la promesse la plus avancée, comme le vrai. Rien ne sort de la machine. */
const hq = vi.fn(async (_url: string, { body }: { body: string }) => {
  const batch: Batch = JSON.parse(body)
  sent.push(batch)
  if (batch.complete_until > reached) reached = batch.complete_until
  return Response.json({ complete_until: reached })
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-02T08:00:00Z") })
  reached = "2026-11-02T07:00:00.000Z"
  vi.stubGlobal("fetch", hq)
  captureLogs(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  captureLogs(null)
  configure(null)
  hq.mockClear()
})

/** Un passage, deux minutes après le précédent : les sortes de faits envoyées. */
async function pass(payload: SendFactsToHqInput): Promise<string[]> {
  vi.setSystemTime(Date.now() + 120_000)
  sent = []
  await job.perform(payload)
  expect(reached).toBe(new Date(Date.now() - 60_000).toISOString())
  return sent.flatMap(({ facts }) => facts.map(({ kind }) => kind))
}

it("sans ses réglages, n'envoie rien", async () => {
  configure({ ...config(), hq: null })
  await job.perform({})
  expect(hq).not.toHaveBeenCalled()
})

it("l'envoi demandé mais éteint se dit à chaque passage", async () => {
  const lines: string[] = []
  captureLogs((line) => lines.push(line))
  configure({ ...config(), hq: null, hqRefusal: "fichier du secret illisible" })
  await job.perform({})
  expect(hq).not.toHaveBeenCalled()
  expect(lines.map((line) => JSON.parse(line))).toEqual([
    expect.objectContaining({ level: "error", reason: "fichier du secret illisible" }),
  ])
})

it(
  "transmet la sorte de passage : « événements » laisse les classes au passage complet",
  inRollback(async () => {
    configure({ ...config(), hq: { url: "https://hq.test", secret: "s".repeat(32) } })
    const classroom = await create("classrooms", { name: "3e 1" })
    expect(await pass({})).toContain("classroom_saved")
    await db().updateTable("classrooms").set({ name: "3e 2" }).where("id", "=", classroom.id).execute()
    expect(await pass({ only: "events" })).not.toContain("classroom_saved")
    expect(await pass({})).toEqual(["classroom_saved"])
  }),
)
