import { expect, test } from "vitest"
import { Door } from "../../../src/analytics/entities/door.ts"
import { Feature } from "../../../src/analytics/entities/feature.ts"
import type { FeatureUsageSegment } from "../../../src/analytics/entities/feature-usage.ts"
import { SchoolWeek } from "../../../src/analytics/entities/school-week.ts"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import type { FeatureAdoption, FeatureUsageReadPort } from "../../../src/analytics/ports/feature-usage-read-port.ts"
import { BuildFeatureUsage } from "../../../src/analytics/use-cases/build-feature-usage.ts"
import { director, student, teacher, team } from "../fakes.ts"

const week = new SchoolWeek({ monday: "2026-11-30" })
const [FROM, TO] = ["2026-11-07", "2026-12-06"]

type Data = {
  adoption?: Partial<Record<Feature, FeatureAdoption>>
  retention?: Partial<Record<Feature, number>>
  interest?: Partial<Record<Door, number>>
}
const table = <K extends string, V>(keys: readonly K[], values: Partial<Record<K, V>> | undefined, empty: V) =>
  Object.fromEntries(keys.map((key) => [key, values?.[key] ?? empty])) as Record<K, V>

const run = async (data: Data = {}, actor: typeof team | null = team, segment: FeatureUsageSegment = "students") => {
  const calls: unknown[][] = []
  const usage: FeatureUsageReadPort = {
    adoption: async (input) => {
      calls.push(["adoption", input.segment, input.from, input.to])
      return table(Feature.ALL, data.adoption, { users: 0, base: 0, activeDays: null })
    },
    retentionS4: async (input) => {
      calls.push(["retentionS4", input.segment, input.week.monday])
      return table<Feature, number | null>(Feature.ALL, data.retention, null)
    },
    interest: async (input) => {
      calls.push(["interest", input.from, input.to])
      return table(Door.ALL, data.interest, 0)
    },
  }
  return { calls, result: await new BuildFeatureUsage({ usage, policy: new ReadCockpitPolicy() }).call({ actor, segment, week }) }
}
const report = async (...args: Parameters<typeof run>) => {
  const { result } = await run(...args)
  if (!result.ok) throw new Error(result.code)
  return result.value
}

test("lit les 30 jours qui finissent au dimanche de la semaine, pour le segment choisi", async () => {
  expect((await run({}, team, "teachers")).calls).toEqual([
    ["adoption", "teachers", FROM, TO],
    ["retentionS4", "teachers", "2026-11-30"],
    ["interest", FROM, TO],
  ])
})

test("86 actifs sur 100 et 44 % de retour : Cœur", async () => {
  const data = { adoption: { assignments: { users: 86, base: 100, activeDays: 5.1 } }, retention: { assignments: 44 } }
  expect((await report(data)).rows[0]).toEqual({
    feature: "assignments",
    users: 86,
    base: 100,
    adoption: 86,
    activeDays: 5.1,
    retention: 44,
    verdict: "core",
  })
})

test("les lignes suivent la liste fermée ; sans actif, ni adoption ni verdict", async () => {
  const { rows } = await report()
  expect(rows.map(({ feature }) => feature)).toEqual(Feature.ALL)
  expect(rows[0]).toMatchObject({ adoption: null, verdict: null })
})

test("jamais utilisée parmi 100 actifs : 0 % et trop tôt, pas un tiret", async () => {
  const { rows } = await report({ adoption: { practice: { users: 0, base: 100, activeDays: null } } })
  expect(rows[1]).toMatchObject({ feature: "practice", adoption: 0, activeDays: null, retention: null, verdict: "too_early" })
})

test("peu utilisée mais gardée : Pousser ; pas gardée : Améliorer", async () => {
  const { rows } = await report({
    adoption: { practice: { users: 23, base: 100, activeDays: 3.4 }, revision_sheets: { users: 31, base: 100, activeDays: 2.2 } },
    retention: { practice: 61, revision_sheets: 29.9 },
  })
  expect([rows[1]?.verdict, rows[2]?.verdict]).toEqual(["push", "improve"])
})

test("chaque porte est listée, 0 sans clic", async () => {
  const { doors } = await report({ interest: { subscribe: 7 } })
  expect(doors.map(({ door, count }) => [door, count])).toEqual([
    ["subscribe", 7],
    ["littera", 0],
    ["composa", 0],
    ["homework_ci", 0],
  ])
})

test("le rapport porte le segment, la période et la base commune", async () => {
  const adoption = table(Feature.ALL, {}, { users: 1, base: 40, activeDays: 1 })
  expect(await report({ adoption }, team, "teachers")).toMatchObject({ segment: "teachers", from: FROM, to: TO, base: 40 })
})

test("hors équipe, refusé et rien n'est lu", async () => {
  for (const actor of [teacher, director, student, null]) {
    const { result, calls } = await run({}, actor)
    expect(result).toMatchObject({ ok: false, code: "forbidden" })
    expect(calls).toEqual([])
  }
})
