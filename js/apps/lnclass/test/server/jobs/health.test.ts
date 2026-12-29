import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it, vi } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import { SampleStore } from "#server/infrastructure/health/sample-store.ts"
import purgeSamples from "#server/jobs/health/purge-samples.job.ts"
import { withDatabase } from "../../support/index.ts"

withDatabase()
afterEach(() => {
  captureLogs(null)
  vi.restoreAllMocks()
})

const HOUR = 3_600_000
const sample = (days: number, key: string) =>
  create("health_samples", { hour: new Date(Math.floor((Date.now() - days * 24 * HOUR) / HOUR) * HOUR), kind: "request", key, count: 1 })

it(
  "une mesure de 91 jours part, une de 89 jours reste, et le nombre se journalise, zéro compris",
  inRollback(async () => {
    const lines: unknown[] = []
    captureLogs((line) => lines.push(JSON.parse(line)))
    await sample(91, "old#show")
    await sample(89, "recent#show")
    expect(await purgeSamples.perform({})).toBe(1)
    expect(await db().selectFrom("health_samples").select("key").execute()).toEqual([{ key: "recent#show" }])
    expect(await purgeSamples.perform({})).toBe(0)
    expect(lines).toMatchObject([
      { event: "health_samples_purged", rows: 1 },
      { event: "health_samples_purged", rows: 0 },
    ])
  }),
)

it("un échec n'est jamais avalé ; la tâche passe chaque nuit à l'heure de config/recurring.yml", async () => {
  vi.spyOn(SampleStore.prototype, "purge").mockRejectedValue(new Error("panne"))
  await expect(purgeSamples.perform({})).rejects.toThrow("panne")
  expect([purgeSamples.name, purgeSamples.cron]).toEqual(["health/purge_samples", "45 5 * * *"])
})
