import { expect, test } from "vitest"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import { BuildCallList } from "../../../src/analytics/use-cases/build-call-list.ts"
import { range, teacher, team, usage } from "../fakes.ts"

const people = (from: number, to: number) => range(from, to).map((id) => usage(id))
const users = { callCandidates: async () => ({ heavy: people(1, 6), new: people(7, 12), dropped: people(13, 18) }) }
const call = (today: string, actor = team) =>
  new BuildCallList({ users, policy: new ReadCockpitPolicy() }).call({ actor, role: "students", today })

test("l'équipe a dix personnes, tirées pour le lundi de la semaine", async () => {
  const result = await call("2026-12-10")
  expect(result).toMatchObject({ ok: true, value: { weekMonday: "2026-12-07" } })
  expect(result.ok && result.value.entries.length).toBe(10)
  expect(await call("2026-12-13")).toEqual(result)
})

test("tout autre compte est refusé", async () => {
  expect(await call("2026-12-10", teacher)).toMatchObject({ code: "forbidden" })
})
