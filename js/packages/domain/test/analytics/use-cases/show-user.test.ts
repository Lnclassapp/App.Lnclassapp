import { expect, test } from "vitest"
import { UserInterview } from "../../../src/analytics/entities/user-interview.ts"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import { ShowUser } from "../../../src/analytics/use-cases/show-user.ts"
import { teacher, team, usage } from "../fakes.ts"

const awa = usage(41, "pub-1")
const events = [{ name: "lesson_read", occurredAt: new Date("2026-12-09T00:00:00Z") }]
const run = async (publicId: string, actor = team, interview: UserInterview | null = null) => {
  const read: unknown[] = []
  const useCase = new ShowUser({
    users: {
      find: async (input) => (input.publicId === "pub-1" ? awa : null),
      recentEvents: async (input) => {
        read.push(input)
        return events
      },
      measuredSince: async () => "2026-12-01",
    },
    interviews: { find: async () => interview },
    names: { firstNames: async (ids) => new Map(ids.flatMap((id) => (id === null ? [] : [[id, `Fatou${id}`] as const]))) },
    policy: new ReadCockpitPolicy(),
  })
  return { read, result: await useCase.call({ actor, publicId, today: "2026-12-10" }) }
}

test("rend l'usage, le suivi, les faits récents, la date de mesure et les prénoms", async () => {
  const interview = new UserInterview({ userId: 41, contactedAt: new Date("2026-12-10T00:00:00Z"), updatedById: 5 })
  const { read, result } = await run("pub-1", team, interview)
  const value = { usage: awa, interview, events, measuredSince: "2026-12-01", editorName: "Fatou5", viewerName: "Fatou1" }
  expect(result).toEqual({ ok: true, value })
  expect(read).toEqual([{ userId: 41, limit: 30 }])
})

test("sans suivi, personne n'a écrit", async () => {
  expect((await run("pub-1")).result).toMatchObject({ value: { interview: null, editorName: null } })
})

test("une personne inconnue est introuvable et aucun fait n'est lu", async () => {
  const { read, result } = await run("nope")
  expect(result).toMatchObject({ ok: false, code: "not_found" })
  expect(read).toEqual([])
})

test("hors équipe, refusé", async () => {
  expect((await run("pub-1", teacher)).result).toMatchObject({ ok: false, code: "forbidden" })
})
