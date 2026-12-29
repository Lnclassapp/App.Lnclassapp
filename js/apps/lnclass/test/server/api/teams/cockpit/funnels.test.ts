import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { FunnelsModel } from "#contracts/teams/cockpit/funnels.ts"
import funnels from "#server/api/teams/cockpit/funnels.routes.ts"
import { logEvent } from "../../../../analytics/repositories/journal.ts"
import { testApp, withDatabase } from "../../../../support/index.ts"
import { onCockpitDay, range, read } from "./support.ts"

withDatabase()
onCockpitDay()
testApp(funnels)

const PATH = "/api/teams/dashboard/funnel"
const SIGNUP = Date.parse("2026-11-12T09:00:00Z")
const HOUR = 3_600_000
type Teachers = Extract<FunnelsModel, { population: "teachers" }>
type Students = Extract<FunnelsModel, { population: "students" }>

const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))

async function seedTeacher(id: number, steps: number, flow = "standard") {
  const at = (hours: number) => new Date(SIGNUP + hours * HOUR)
  const teacher = { user_id: id, role: "teacher" }
  await logEvent("signup_completed", { ...teacher, at: at(0), school_id: 1, properties: { flow }, dedup_key: `user:${id}` })
  const classroom_id = 100 + id
  if (steps >= 3) await logEvent("class_created", { ...teacher, at: at(1), classroom_id, dedup_key: `class:${id}` })
  if (steps >= 4) await logEvent("class_link_shared", { ...teacher, at: at(2), classroom_id, dedup_key: `share:${id}` })
  if (steps < 5) return
  for (const n of range(0, 5))
    await logEvent("signup_completed", { at: at(24), user_id: id * 100 + n, classroom_id, dedup_key: `user:${id * 100 + n}` })
}
const steps = async () => (await read<Teachers>(PATH)).funnel.steps

check("5 élèves inscrits et aucun devoir : l'enseignant s'arrête à l'étape 5", async () => {
  await seedTeacher(1, 5)
  const model = await read<Teachers>(PATH)
  expect(model).toMatchObject({ population: "teachers", from: "2026-11-09", to: "2026-12-06" })
  expect(model.funnel.steps.map(({ count }) => count)).toEqual([1, 1, 1, 1, 1, 0, 0])
})

check("la première marche vaut 100 %, les autres leur part de la précédente et le délai médian", async () => {
  await seedTeacher(1, 5)
  await seedTeacher(2, 3)
  const [first, , , fourth, fifth] = await steps()
  expect(first).toMatchObject({ count: 2, share: 100 })
  expect(fourth).toMatchObject({ conversion: 50 })
  expect(fifth).toMatchObject({ medianDays: 1 })
})

check("les deux plus fortes pertes et les canaux d'arrivée, une recherche avant un collègue", async () => {
  await seedTeacher(1, 5, "colleague")
  await seedTeacher(2, 3)
  await seedTeacher(3, 3)
  const { drops, channels } = (await read<Teachers>(PATH)).funnel
  expect(drops).toHaveLength(2)
  expect(channels.map(({ channel, signups }) => [channel, signups])).toEqual([
    ["standard", 2],
    ["colleague", 1],
  ])
})

check("sans inscription, toutes les marches sont à zéro", async () => {
  expect((await steps()).every(({ count }) => count === 0)).toBe(true)
})

check("les élèves lisent l'entonnoir AARRR", async () => {
  for (const n of range(0, 5)) await logEvent("signup_completed", { at: new Date(SIGNUP), user_id: 500 + n, dedup_key: `user:${500 + n}` })
  const model = await read<Students>(`${PATH}?population=students`)
  expect(model.population).toBe("students")
  expect(model.steps).toHaveLength(6)
  expect(model.steps[1]?.count).toBe(5)
})

check("une population inconnue ou en tableau vaut les enseignants", async () => {
  for (const query of ["?population=x", "?population[]=students"])
    expect((await read<FunnelsModel>(`${PATH}${query}`)).population, query).toBe("teachers")
})
