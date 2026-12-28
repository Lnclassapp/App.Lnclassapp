import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, test, vi } from "vitest"
import { OverviewReadRepository } from "#server/infrastructure/health/repositories/overview-read-repository.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const SINCE = new Date("2026-12-02T10:00:00Z")

test("la fenêtre est passée à la requête, et ses faits rendus tels quels", async () => {
  const facts = {
    firstSampleAt: null,
    screens: [],
    requests: 12,
    serverErrors: 0,
    failedJobs: [],
    push: {},
    nightlyDay: null,
    nightlyRunFailed: null,
  }
  const call = vi.fn().mockResolvedValue(facts)
  expect(await new OverviewReadRepository({ query: { call } }).facts({ since: SINCE })).toBe(facts)
  expect(call).toHaveBeenCalledExactlyOnceWith({ since: SINCE })
})

test(
  "par défaut, il lit les vraies tables",
  inRollback(async () => {
    const hour = new Date("2026-12-08T14:00:00Z")
    await create("health_samples", { hour, kind: "request", key: "teams/cockpit/features#show", count: 2, le_100: 2 })
    expect((await new OverviewReadRepository().facts({ since: SINCE })).requests).toBe(2)
  }),
)
