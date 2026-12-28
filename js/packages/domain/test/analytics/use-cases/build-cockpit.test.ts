import { expect, test } from "vitest"
import { HolidayCalendar, type HolidayPeriod } from "../../../src/analytics/entities/holiday-calendar.ts"
import { SchoolWeek } from "../../../src/analytics/entities/school-week.ts"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import type { CockpitActivation, CockpitInflow, CockpitReadPort, CockpitRetention } from "../../../src/analytics/ports/cockpit-read-port.ts"
import { BuildCockpit } from "../../../src/analytics/use-cases/build-cockpit.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"
import { teacher, team } from "../fakes.ts"

const MONDAY = "2026-11-30"
const LAST = "2026-11-23"
const BEFORE = "2026-11-16"
const week = new SchoolWeek({ monday: MONDAY })
const weeks = SchoolWeek.recent(12, { today: "2026-12-07" })

type Table<T> = Record<string, T>
type Data = {
  students?: Table<number>
  teachers?: Table<number>
  activation?: Table<CockpitActivation>
  retention?: Table<CockpitRetention>
  classes?: Table<number>
  inflow?: CockpitInflow
  holidays?: HolidayPeriod[]
}

/** Comme les adaptateurs : une clé par semaine demandée. */
const filled = <T>(asked: readonly SchoolWeek[], table: Table<T> | undefined, empty: T) =>
  new Map(asked.map(({ monday }) => [monday, table?.[monday] ?? empty]))

const run = async (data: Data = {}, actor = team) => {
  const calls: string[] = []
  const cockpit: CockpitReadPort = {
    activation: async (input) => filled(input.weeks, data.activation, { signups: 0, activated: 0 }),
    retention: async (input) => filled(input.weeks, data.retention, { cohort: 0, retained: 0 }),
    activeClasses: async (input) => filled(input.weeks, data.classes, 0),
    inflow: async () => data.inflow ?? { sources: [], cardsActivated: 0 },
  }
  const weeklyActives: ConstructorParameters<typeof BuildCockpit>[0]["weeklyActives"] = {
    series: async ({ role, weeks: asked }) => {
      calls.push(role)
      return filled(asked, role === "student" ? data.students : data.teachers, 0)
    },
  }
  const calendar = new HolidayCalendar(data.holidays ?? [])
  const result = await new BuildCockpit({ weeklyActives, cockpit, policy: new ReadCockpitPolicy() }).call({ actor, week, weeks, calendar })
  return { result, calls }
}
const build = async (data: Data) => {
  const { result } = await run(data)
  if (!result.ok) throw new Error(result.code)
  return result.value
}

test("hors équipe, rien n'est rendu ni lu", async () => {
  const { result, calls } = await run({}, teacher)
  expect(result).toMatchObject({ ok: false, code: "forbidden" })
  expect(calls).toEqual([])
})

test("la North Star : les apprenants de la semaine et ceux de la précédente", async () => {
  expect(await build({ students: { [MONDAY]: 132, [LAST]: 120 } })).toMatchObject({ learners: 132, previousLearners: 120 })
})

test("une semaine sans exercice n'a pas de North Star", async () => {
  expect(await build({ students: { [LAST]: 120 } })).toMatchObject({ learners: null, previousLearners: 120 })
})

test("la série couvre douze semaines et l'objectif lit la dernière semaine scolaire", async () => {
  const past = Object.fromEntries([1, 2, 3, 4].map((index) => [addDays(MONDAY, -7 * index), 120]))
  const summary = await build({ students: { ...past, [MONDAY]: 100 } })
  expect([summary.series.size, summary.goal.target, summary.goal.missing(100)]).toEqual([12, 126, 26])
})

test("la semaine précédente saute les vacances, pour l'écart comme pour les leviers", async () => {
  const summary = await build({
    students: { [MONDAY]: 110, [LAST]: 5, [BEFORE]: 100 },
    holidays: [{ startsOn: LAST, endsOn: "2026-11-29" }],
    activation: { [MONDAY]: { signups: 10, activated: 4 }, [BEFORE]: { signups: 10, activated: 2 } },
  })
  expect(summary).toMatchObject({ previousLearners: 100, levers: { activated: { value: 4, previous: 2, share: 40 } } })
})

test("les leviers portent leur valeur et la précédente", async () => {
  const summary = await build({
    students: { [MONDAY]: 10, [LAST]: 10 },
    teachers: { [MONDAY]: 164, [LAST]: 158 },
    activation: { [MONDAY]: { signups: 100, activated: 41 } },
    retention: { [MONDAY]: { cohort: 100, retained: 58 }, [LAST]: { cohort: 100, retained: 61 } },
    classes: { [MONDAY]: 121, [LAST]: 121 },
  })
  expect(summary.levers).toEqual({
    activated: { value: 41, previous: 0, share: 41 },
    retention: { value: 58, previous: 61 },
    teachers: { value: 164, previous: 158 },
    classes: { value: 121, previous: 121 },
  })
})

test("une cohorte sans élève n'a pas de rétention, plutôt que 0 %", async () => {
  expect((await build({ students: { [MONDAY]: 10 } })).levers).toMatchObject({ retention: { value: null }, activated: { share: null } })
})

test("sans semaine précédente, les leviers n'ont pas de valeur précédente", async () => {
  const holidays = weeks.slice(0, 11).map(({ monday, sunday }) => ({ startsOn: monday, endsOn: sunday }))
  const { levers } = await build({ students: { [MONDAY]: 10 }, holidays })
  expect(Object.values(levers).map(({ previous }) => previous)).toEqual([null, null, null, null])
})

test("ce qui a bougé : au-delà de 10 %, le plus ample d'abord, la rétention en points", async () => {
  const summary = await build({
    students: { [MONDAY]: 10, [LAST]: 10 },
    teachers: { [MONDAY]: 150, [LAST]: 100 },
    retention: { [MONDAY]: { cohort: 100, retained: 40 }, [LAST]: { cohort: 100, retained: 100 } },
    classes: { [MONDAY]: 100, [LAST]: 100 },
  })
  expect(summary.movements).toMatchObject([
    { key: "retention", unit: "points", points: -60 },
    { key: "teachers", unit: "percent", points: null },
  ])
})

test("l'acquisition et le revenu viennent des entrées de la semaine", async () => {
  const inflow = { sources: [{ source: "whatsapp", count: 7 }], cardsActivated: 3 }
  expect(await build({ students: { [MONDAY]: 10 }, inflow })).toMatchObject(inflow)
})
