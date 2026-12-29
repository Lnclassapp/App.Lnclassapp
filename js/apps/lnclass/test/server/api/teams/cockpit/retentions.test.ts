import { create, inRollback } from "@lnclass/db/testing"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { expect, it } from "vitest"
import type { RetentionsModel } from "#contracts/teams/cockpit/retentions.ts"
import retentions from "#server/api/teams/cockpit/retentions.routes.ts"
import { logSignup } from "../../../../analytics/repositories/journal.ts"
import { testApp, withDatabase } from "../../../../support/index.ts"
import { actives, onCockpitDay, range, read, studentFact } from "./support.ts"

withDatabase()
onCockpitDay()
testApp(retentions)

const COHORT = "2026-11-02"
const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
const page = (query = "") => read<RetentionsModel>(`/api/teams/dashboard/retention${query}`)
const active = (first: number, week_start: CalendarDate, role = "student") => actives(1, { first, week_start, role })

check("une cohorte qui n'a pas atteint S+6 laisse la cellule vide, pas 0 %", async () => {
  await studentFact(1, COHORT)
  await studentFact(2, COHORT)
  await active(1, addDays(COHORT, 7))
  const { segments, curve } = await page()
  expect(segments).toEqual([{ name: null, cohorts: [{ monday: COHORT, size: 2, cells: [50, 0, 0, 0, null, null] }] }])
  expect(curve).toBeNull()
})

check("une semaine de vacances se dit dans sa cellule", async () => {
  await create("school_holidays", { starts_on: "2026-11-09", ends_on: "2026-11-15", label: "Fictives" })
  await studentFact(1, COHORT)
  await active(1, addDays(COHORT, 7))
  expect((await page()).segments[0]?.cohorts[0]?.cells[0]).toBe("holiday")
})

check("les enseignants actifs viennent du cumul hebdomadaire", async () => {
  await logSignup(10, { at: addDays(COHORT, 1), role: "teacher" })
  await logSignup(11, { at: addDays(COHORT, 1), role: "teacher" })
  await active(10, addDays(COHORT, 7), "teacher")
  const { population, segments } = await page("?population=teachers")
  expect(population).toBe("teachers")
  expect(segments[0]?.cohorts[0]).toMatchObject({ size: 2, cells: [50, 0, 0, 0, null, null] })
})

check("la courbe est celle de la dernière cohorte complète", async () => {
  await studentFact(1, "2026-10-12")
  await active(1, addDays("2026-10-12", 42))
  expect((await page()).curve).toEqual({ monday: "2026-10-12", rates: [0, 0, 0, 0, 0, 100] })
})

check("par établissement : un tableau par établissement nommé, « non renseigné » en dernier", async () => {
  const school = await create("schools", { name: "Lycée Savane" })
  await studentFact(1, COHORT, { school_id: school.id })
  await studentFact(2, COHORT)
  await studentFact(3, COHORT)
  const { split, segments } = await page("?split=school")
  expect(split).toBe("school")
  expect(segments.map(({ name, cohorts }) => [name, cohorts.length])).toEqual([
    ["Lycée Savane", 1],
    [null, 1],
  ])
})

check("les 6 plus grandes découpes seulement, les autres comptées", async () => {
  for (const id of range(1, 9)) await studentFact(id, COHORT, { school_id: (await create("schools", { name: `École ${id}` })).id })
  await studentFact(99, COHORT, { school_id: (await create("schools", { name: "École 0" })).id })
  const { segments, hiddenSegments } = await page("?split=school")
  expect([segments.length, hiddenSegments]).toEqual([6, 3])
})

check("un choix inconnu ou mal écrit vaut les élèves, sans découpe", async () => {
  await studentFact(1, COHORT)
  for (const query of ["?population=nope&split=nope", "?population[]=teachers&split[a]=b", "?population=%3Cscript%3E"]) {
    const model = await page(query)
    expect(model, query).toMatchObject({ population: "students", split: "all" })
    expect(model.segments).toHaveLength(1)
  }
})

check("aucune inscription : aucune découpe, aucune courbe", async () => {
  expect(await page()).toMatchObject({ segments: [], hiddenSegments: 0, curve: null })
})
