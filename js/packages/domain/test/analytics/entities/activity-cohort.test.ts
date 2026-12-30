import { expect, test } from "vitest"
import { ActivityCohort } from "../../../src/analytics/entities/activity-cohort.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"

const TODAY = "2026-12-10"
const ROLLED = "2026-12-09"
const build = (dates: { from?: unknown; to?: unknown } = {}, rolledThrough: string | null = ROLLED) =>
  ActivityCohort.fromParams({ from: null, to: null, ...dates, today: TODAY, rolledThrough })

test("par défaut, les 7 jours qui finissent 30 jours avant le dernier jour agrégé", () => {
  expect(build()).toMatchObject({ from: addDays(ROLLED, -36), to: addDays(ROLLED, -30), isDefaulted: true })
})

test("sans jour agrégé, le défaut se cale sur hier", () => {
  expect(build({}, null)).toMatchObject({ from: addDays(TODAY, -37), to: addDays(TODAY, -31) })
})

test("des dates lisibles sont gardées", () => {
  expect(build({ from: "2026-10-01", to: "2026-10-10" })).toMatchObject({ from: "2026-10-01", to: "2026-10-10", isDefaulted: false })
})

test.each([
  { from: "2026-10-01" },
  { to: "2026-10-01" },
  { from: "x", to: "2026-10-10" },
  { from: ["2026-10-01"], to: "2026-10-10" },
  { from: "2026-10-01", to: "2027-01-01" },
  { from: "2027-01-01", to: "2027-02-01" },
])("une date absente, illisible, non textuelle ou future donne le défaut : %j", (dates) => {
  expect(build(dates)).toMatchObject({ to: addDays(ROLLED, -30), isDefaulted: true })
})

test("des dates inversées sont remises dans l'ordre", () => {
  expect(build({ from: "2026-10-10", to: "2026-10-01" })).toMatchObject({ from: "2026-10-01", to: "2026-10-10" })
})

test("une cohorte de plus de 31 jours est ramenée aux 31 derniers", () => {
  expect(build({ from: "2026-01-01", to: "2026-10-10" })).toMatchObject({ from: "2026-09-10", to: "2026-10-10" })
})

test("J+n est atteint quand la fin de la cohorte plus n est un jour agrégé", () => {
  const cohort = build({ from: "2026-11-01", to: "2026-11-09" })
  expect(cohort.isReached(30, { rolledThrough: "2026-12-09" })).toBe(true)
  expect(cohort.isReached(31, { rolledThrough: "2026-12-09" })).toBe(false)
  expect(cohort.isReached(1, { rolledThrough: "2026-11-10" })).toBe(true)
  expect(cohort.isReached(1, { rolledThrough: null })).toBe(false)
})
