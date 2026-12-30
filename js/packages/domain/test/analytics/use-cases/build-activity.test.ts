import { expect, test } from "vitest"
import { ActivityCohort } from "../../../src/analytics/entities/activity-cohort.ts"
import { ActivityPeriod } from "../../../src/analytics/entities/activity-period.ts"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import type {
  ActivityReadPort,
  CohortReturns,
  DayActives,
  DayCounts,
  SchoolOption,
} from "../../../src/analytics/ports/activity-read-port.ts"
import { BuildActivity } from "../../../src/analytics/use-cases/build-activity.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"
import { range, teacher, team } from "../fakes.ts"

const NOW = new Date("2026-12-10T14:20:00Z")
const TODAY = "2026-12-10"
const ago = (days: number) => addDays(TODAY, -days)

const counts = (some: Partial<DayCounts> = {}): DayCounts => ({
  students: 0,
  teachers: 0,
  schoolAdmins: 0,
  signups: 0,
  exercises: 0,
  ...some,
})
const actives = (day: string, dau: number, wau: number, mau: number): DayActives => ({ day, dau, wau, mau })
const returns = (size: number, byStep: Record<number, number> = {}): CohortReturns => ({
  size,
  returns: new Map(range(1, 30).map((step) => [step, byStep[step] ?? 0])),
})

type Data = {
  today?: DayCounts
  hours?: Record<string, DayCounts>
  series?: DayActives[]
  schools?: SchoolOption[]
  first?: string
  rolled?: string
  cohort?: CohortReturns
}
class FakeActivity implements ActivityReadPort {
  readonly calls: unknown[][] = []
  readonly #data: Data

  constructor(data: Data = {}) {
    this.#data = data
  }

  async todayCounts({ day, schoolId }: { day: string; schoolId: number | null }) {
    this.calls.push(["todayCounts", day, schoolId])
    return this.#data.today ?? counts()
  }
  async countsAtHour({ day, hour, schoolId }: { day: string; hour: number; schoolId: number | null }) {
    this.calls.push(["countsAtHour", day, hour, schoolId])
    return this.#data.hours?.[day] ?? null
  }
  async dailyActives(input: Parameters<ActivityReadPort["dailyActives"]>[0]) {
    this.calls.push(["dailyActives", input.from, input.to, input.roles, input.schoolId])
    return this.#data.series ?? []
  }
  async firstRolledDay() {
    return this.#data.first ?? null
  }
  async rolledThrough() {
    return this.#data.rolled ?? null
  }
  async activeSchools({ since }: { since: string }) {
    this.calls.push(["activeSchools", since])
    return this.#data.schools ?? []
  }
  async schoolIdFor({ publicId }: { publicId: unknown }) {
    return publicId === "ecole-a" ? 7 : null
  }
  async cohortReturns({ population, from, to, schoolId }: Parameters<ActivityReadPort["cohortReturns"]>[0]) {
    this.calls.push(["cohortReturns", population, from, to, schoolId])
    return this.#data.cohort ?? returns(0)
  }
}

const useCase = (port: FakeActivity) => new BuildActivity({ activity: port, policy: new ReadCockpitPolicy() })
const cohort = (from = ago(40), to = ago(34)) => ActivityCohort.fromParams({ from, to, today: TODAY, rolledThrough: ago(1) })
const period = (preset = "30d", from: string | null = null, to: string | null = null) =>
  ActivityPeriod.fromParams({ period: preset, from, to, today: TODAY, firstDay: null })
const base = { actor: team, schoolId: null }

test("hors équipe, tout est refusé avant la moindre lecture", async () => {
  const port = new FakeActivity()
  const activity = useCase(port)
  const refused = { actor: teacher, schoolId: null }
  const results = [
    await activity.frame({ actor: teacher, today: TODAY, schoolPublicId: null }),
    await activity.today({ ...refused, now: NOW, role: "all" }),
    await activity.period({ ...refused, period: period(), today: TODAY, role: "all" }),
    await activity.retention({ ...refused, population: "students", cohort: cohort(), rolledThrough: ago(1) }),
  ]
  for (const result of results) expect(result).toMatchObject({ ok: false, code: "forbidden" })
  expect(port.calls).toEqual([])
})

test("les repères : jours agrégés, établissements actifs sur 90 jours, établissement choisi", async () => {
  const schools = [{ publicId: "ecole-a", name: "A" }]
  const port = new FakeActivity({ first: ago(40), rolled: ago(1), schools })
  const frame = (schoolPublicId: string | null) => useCase(port).frame({ actor: team, today: TODAY, schoolPublicId })
  expect(await frame("ecole-a")).toEqual({ ok: true, value: { firstDay: ago(40), rolledThrough: ago(1), schools, schoolId: 7 } })
  expect(port.calls).toEqual([["activeSchools", ago(89)]])
  for (const unknown of ["inconnu", null]) expect(await frame(unknown)).toMatchObject({ value: { schoolId: null } })
})

test("Aujourd'hui : cinq tuiles, avec hier et J-7 à la même heure", async () => {
  const port = new FakeActivity({
    today: counts({ students: 3, teachers: 1, schoolAdmins: 1, signups: 3, exercises: 4 }),
    hours: { [ago(1)]: counts({ students: 5, teachers: 1, signups: 1, exercises: 2 }), [ago(7)]: counts({ students: 2 }) },
  })
  expect(await useCase(port).today({ ...base, now: NOW, role: "all" })).toMatchObject({
    value: {
      hour: 14,
      tiles: [
        { key: "students", value: 3, yesterday: 5, lastWeek: 2 },
        { key: "teachers", value: 1, yesterday: 1, lastWeek: 0 },
        { key: "schoolAdmins", value: 1, yesterday: 0, lastWeek: 0 },
        { key: "signups", value: 3, yesterday: 1, lastWeek: 0 },
        { key: "exercises", value: 4, yesterday: 2, lastWeek: 0 },
      ],
    },
  })
  expect(port.calls).toContainEqual(["countsAtHour", ago(1), 14, null])
  expect(port.calls).toContainEqual(["countsAtHour", ago(7), 14, null])
})

test("un jour comparé non agrégé est null, jamais 0", async () => {
  const port = new FakeActivity({ hours: { [ago(7)]: counts({ students: 2 }) } })
  const result = await useCase(port).today({ ...base, now: NOW, role: "all" })
  expect(result.ok && result.value.tiles[0]).toMatchObject({ yesterday: null, lastWeek: 2 })
})

test.each([
  ["student", ["students", "signups", "exercises"]],
  ["teacher", ["teachers", "signups"]],
  ["school_admin", ["schoolAdmins"]],
  ["inconnu", ["students", "teachers", "schoolAdmins", "signups", "exercises"]],
])("le rôle %s ne garde que ses tuiles", async (role, keys) => {
  const result = await useCase(new FakeActivity()).today({ actor: team, now: NOW, role, schoolId: 7 })
  expect(result.ok && result.value.tiles.map(({ key }) => key)).toEqual(keys)
})

test("la période moyenne les DAU des jours clos ; WAU et MAU sont ceux du dernier", async () => {
  const series = [actives(ago(3), 10, 20, 100), actives(ago(2), 20, 30, 100), actives(ago(1), 15, 40, 120)]
  const port = new FakeActivity({ series, today: counts({ students: 6 }) })
  expect(await useCase(port).period({ ...base, period: period(), today: TODAY, role: "student" })).toEqual({
    ok: true,
    value: { series, liveDau: 6, dauAverage: 15, wau: 40, mau: 120, ratio: 12.5, lastDay: ago(1) },
  })
  expect(port.calls).toContainEqual(["dailyActives", ago(29), TODAY, ["student"], null])
})

test("une période passée n'a pas de DAU en direct", async () => {
  const port = new FakeActivity({ series: [actives(ago(1), 8, 8, 8)] })
  const past = period("custom", ago(9), ago(1))
  expect(await useCase(port).period({ actor: team, period: past, today: TODAY, role: "all", schoolId: 3 })).toMatchObject({
    value: { liveDau: null, dauAverage: 8 },
  })
})

test("sans jour agrégé la période est vide ; sans MAU, pas de ratio", async () => {
  const read = (series: DayActives[]) =>
    useCase(new FakeActivity({ series })).period({ ...base, period: period(), today: TODAY, role: "all" })
  expect(await read([])).toMatchObject({ value: { series: [], dauAverage: null, ratio: null, wau: null, lastDay: null } })
  expect(await read([actives(ago(1), 0, 0, 0)])).toMatchObject({ value: { dauAverage: 0, ratio: null } })
})

test("un jour agrégé égal à aujourd'hui est ignoré", async () => {
  const port = new FakeActivity({ series: [actives(TODAY, 1, 1, 1), actives(ago(1), 4, 5, 6)] })
  expect(await useCase(port).period({ ...base, period: period(), today: TODAY, role: "all" })).toMatchObject({
    value: { series: [{ day: ago(1) }], dauAverage: 4 },
  })
})

test("« Aujourd'hui » seul : DAU en direct, WAU et MAU de la veille", async () => {
  const port = new FakeActivity({ series: [actives(ago(1), 15, 40, 120)], today: counts({ students: 6 }) })
  expect(await useCase(port).period({ ...base, period: period("today"), today: TODAY, role: "student" })).toEqual({
    ok: true,
    value: { series: [], liveDau: 6, dauAverage: 6, wau: 40, mau: 120, ratio: 5, lastDay: ago(1) },
  })
  expect(port.calls).toContainEqual(["dailyActives", ago(1), ago(1), ["student"], null])
})

test("« Aujourd'hui » seul sans jour clos : ni WAU, ni MAU, ni ratio", async () => {
  const port = new FakeActivity({ today: counts({ students: 6 }) })
  expect(await useCase(port).period({ ...base, period: period("today"), today: TODAY, role: "student" })).toMatchObject({
    value: { dauAverage: 6, wau: null, mau: null, ratio: null },
  })
})

test("Aujourd'hui et Actifs partagent une seule lecture du journal du jour, par établissement", async () => {
  const port = new FakeActivity()
  const activity = useCase(port)
  await activity.today({ ...base, now: NOW, role: "all" })
  await activity.period({ ...base, period: period(), today: TODAY, role: "all" })
  await activity.today({ actor: team, now: NOW, role: "all", schoolId: 7 })
  expect(port.calls.filter(([name]) => name === "todayCounts")).toEqual([
    ["todayCounts", TODAY, null],
    ["todayCounts", TODAY, 7],
  ])
})

const retention = async (data: CohortReturns, input: Partial<Parameters<BuildActivity["retention"]>[0]> = {}) => {
  const port = new FakeActivity({ cohort: data })
  const defaults = { ...base, population: "students", cohort: cohort(), rolledThrough: ago(1) }
  const result = await useCase(port).retention({ ...defaults, ...input })
  if (!result.ok) throw new Error(result.code)
  return { ...result.value, calls: port.calls }
}

test("la rétention donne la taille et le taux de chaque jour atteint", async () => {
  const reached = cohort(ago(36), ago(34))
  const { size, rates, calls, population } = await retention(returns(4, { 1: 2, 7: 1, 30: 4 }), { cohort: reached, schoolId: 3 })
  expect([population, size, ...[1, 2, 7, 30].map((step) => rates.get(step))]).toEqual(["students", 4, 50, 0, 25, 100])
  expect(calls).toEqual([["cohortReturns", "students", reached.from, reached.to, 3]])
})

test("un jour pas encore atteint reste null", async () => {
  const { rates, calls } = await retention(returns(4, { 1: 2 }), { population: "teachers", cohort: cohort(ago(12), ago(10)) })
  expect([1, 14, 30].map((step) => rates.get(step))).toEqual([50, null, null])
  expect(calls[0]?.slice(0, 2)).toEqual(["cohortReturns", "teachers"])
})

test("une cohorte vide n'a pas de taux, une population inconnue vaut les élèves", async () => {
  const { population, size, rates } = await retention(returns(0), { population: "nimporte" })
  expect([population, size, new Set(rates.values())]).toEqual(["students", 0, new Set([null])])
})

test("sans jour agrégé, aucun taux", async () => {
  const { rates } = await retention(returns(3, { 1: 1 }), { rolledThrough: null })
  expect(new Set(rates.values())).toEqual(new Set([null]))
})
