import { expect, test } from "vitest"
import { ActivityPeriod } from "../../../src/analytics/entities/activity-period.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"

const TODAY = "2026-12-10"
const FIRST_DAY = "2026-10-01"
const build = (params: { period?: unknown; from?: unknown; to?: unknown } = {}, firstDay: string | null = FIRST_DAY) =>
  ActivityPeriod.fromParams({ period: null, from: null, to: null, ...params, today: TODAY, firstDay })
const custom = (from: unknown, to: unknown, firstDay?: string | null) => build({ period: "custom", from, to }, firstDay)

test("par défaut, les 30 jours qui finissent aujourd'hui", () => {
  expect(build()).toMatchObject({ preset: "30d", from: "2026-11-11", to: TODAY, includesToday: true })
})

test.each([
  ["today", 0, 0],
  ["yesterday", -1, -1],
  ["7d", -6, 0],
  ["30d", -29, 0],
  ["90d", -89, 0],
] as const)("la période %s compte aujourd'hui comme dernier jour", (period, from, to) => {
  expect(build({ period }, null)).toMatchObject({ from: addDays(TODAY, from), to: addDays(TODAY, to), includesToday: to === 0 })
})

test.each([["nonsense"], [["7d"]], [{ a: "b" }], [7], [""]])("la période %j vaut 30 jours", (period) => {
  expect(build({ period }).preset).toBe("30d")
})

test("une période libre garde ses dates", () => {
  expect(custom("2026-11-01", "2026-11-15")).toMatchObject({
    preset: "custom",
    from: "2026-11-01",
    to: "2026-11-15",
    includesToday: false,
  })
})

test.each([
  ["2026-11-01", null],
  [null, "2026-11-01"],
  ["pasune", "2026-11-15"],
  ["2026-02-31", "2026-11-15"],
  [["2026-11-01"], "2026-11-15"],
  [{ a: 1 }, "2026-11-15"],
])("une période libre du %j au %j retombe sur 30 jours", (from, to) => {
  expect(custom(from, to)).toMatchObject({ preset: "30d", from: addDays(TODAY, -29) })
})

test.each([
  ["des dates inversées sont remises dans l'ordre", "2026-11-15", "2026-11-01", FIRST_DAY, "2026-11-01", "2026-11-15"],
  ["au-delà de 366 jours, les 366 derniers", "2024-01-01", "2026-12-01", null, "2025-12-01", "2026-12-01"],
  ["une fin future est ramenée à aujourd'hui", "2026-12-01", "2027-03-01", FIRST_DAY, "2026-12-01", TODAY],
  ["une période toute future donne aujourd'hui seul", "2027-01-01", "2027-03-01", FIRST_DAY, TODAY, TODAY],
])("%s", (_title, from, to, firstDay, expectedFrom, expectedTo) => {
  expect(custom(from, to, firstDay)).toMatchObject({ from: expectedFrom, to: expectedTo })
})

test("un début avant le premier jour agrégé est borné et le dit", () => {
  expect(custom("2026-01-01", "2026-11-01")).toMatchObject({ from: FIRST_DAY, isClamped: true, clampedFrom: FIRST_DAY })
})

test("une période nommée est bornée aussi", () => {
  expect(build({ period: "90d" }, "2026-12-01")).toMatchObject({ from: "2026-12-01", clampedFrom: "2026-12-01" })
})

test("rien n'est borné si la période commence après, ou sans jour agrégé", () => {
  expect(build({ period: "7d" })).toMatchObject({ isClamped: false, clampedFrom: null })
  expect(build({ period: "90d" }, null).isClamped).toBe(false)
})

test("la clé du libellé nomme la période, les jours vont du plus ancien au plus récent", () => {
  const period = build({ period: "7d" })
  expect(period.labelKey).toBe("periods.7d")
  expect(period.days).toHaveLength(7)
  expect([period.days[0], period.days[6]]).toEqual([period.from, TODAY])
})
