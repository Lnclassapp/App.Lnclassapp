import { describe, expect, it } from "vitest"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import { ReadOverview } from "../../../src/health/use-cases/read-overview.ts"
import { Actor } from "../../../src/identity/entities/actor.ts"
import { DIRECTION, granted, refusal, STUDENT, TEACHER } from "../../billing/fakes.ts"

const NOW = new Date("2026-12-09T10:30:00Z")
const SINCE = new Date("2026-12-02T10:00:00Z")

const read = async (actor: Actor | null) => {
  const calls: Date[] = []
  const overview = {
    facts: async ({ since }: { since: Date }) => {
      calls.push(since)
      return {
        firstSampleAt: new Date("2026-12-04T08:00:00Z"),
        screens: [],
        requests: 200,
        serverErrors: 1,
        failedJobs: [{ className: "A", count: 2 }],
        push: { delivered: 3 },
        nightlyDay: "2026-12-08" as const,
        nightlyRunFailed: false,
      }
    },
  }
  return { result: await new ReadOverview({ overview, policy: new ReadCockpitPolicy() }).call({ actor, now: NOW }), calls }
}

describe("ReadOverview", () => {
  it("l'équipe lit les sept derniers jours, depuis l'heure pleine d'il y a sept jours", async () => {
    const { result, calls } = await read(new Actor({ userId: 1, role: "team", teamRole: "content" }))
    const overview = granted(result)
    expect([calls, overview.since]).toEqual([[SINCE], SINCE])
    expect([overview.requests, overview.serverErrors, overview.failedJobsTotal, overview.nightlyStatus]).toEqual([200, 1, 2, "ok"])
  })

  it.each([DIRECTION, TEACHER, STUDENT, null])("tout autre compte est refusé, et rien n'est lu", async (actor) => {
    const { result, calls } = await read(actor)
    expect([refusal(result), calls]).toEqual([["forbidden", {}], []])
  })
})
