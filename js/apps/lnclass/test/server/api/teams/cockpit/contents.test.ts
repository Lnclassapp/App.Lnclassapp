import { create, inRollback, nextNumber } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { ContentsModel } from "#contracts/teams/cockpit/contents.ts"
import contents, { contentsRoutes } from "#server/api/teams/cockpit/contents.routes.ts"
import { statementsOf } from "../../../../analytics/queries/support.ts"
import { signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { onCockpitDay, range, read } from "./support.ts"

withDatabase()
onCockpitDay()

const PATH = "/api/teams/dashboard/contents"
const INSIDE = new Date("2026-11-20T10:00:00Z")
/** Dans les 30 jours d'avant (8 oct. au 6 nov.). */
const BEFORE = new Date("2026-10-20T10:00:00Z")

const check = (title: string, body: () => Promise<void>, routes = contents) =>
  it(
    title,
    inRollback(async () => {
      testApp(routes)
      await body()
    }),
  )
const page = (query = "") => read<ContentsModel>(`${PATH}${query}`)
type Course = Parameters<typeof create<"courses">>[1]
const course = (given: Course = {}) => create("courses", { status: "published", ...given })
const exercise = async (title = "Exercice", course_id?: number) =>
  create("exercises", { title, status: "published", position: nextNumber(), course_id: course_id ?? (await course()).id })

type Sessions = { completed?: number; abandoned?: number; at?: Date; correct?: number }
async function sessions({ id }: { id: number }, { completed = 0, abandoned = 0, at = INSIDE, correct = 8 }: Sessions) {
  const base = { student_id: (await create("users")).id, exercise_id: id, question_count: 10, started_at: at }
  const done = {
    status: "completed",
    answered_count: 10,
    correct_count: correct,
    progress_percent: 100,
    score_percent: 80,
    completed_at: at,
  }
  for (const _ of range(0, completed)) await create("exercise_sessions", { ...base, ...done })
  for (const _ of range(0, abandoned)) await create("exercise_sessions", { ...base, status: "abandoned" })
}

check("sans séance close, pas de taux d'abandon", async () => {
  expect((await page()).totals.abandonmentRate).toBeNull()
})

check("19 séances : absent ; 20 séances : listé avec ses chiffres et son public_id", async () => {
  await sessions(await exercise("Dix-neuf séances"), { abandoned: 19 })
  const enough = await exercise("Vingt séances")
  await sessions(enough, { abandoned: 20 })
  const { rows, remaining } = await page()
  expect(rows).toMatchObject([
    { exerciseId: enough.public_id, title: "Vingt séances", sessions: 20, abandonmentRate: 100, lostSessions: 20, correctRate: null },
  ])
  expect(remaining).toBe(0)
})

check("30 % tout juste d'abandon ou de bonnes réponses n'est pas listé", async () => {
  await sessions(await exercise(), { completed: 14, abandoned: 6, correct: 3 })
  expect((await page()).rows).toEqual([])
})

check("trois lignes, triées par séances perdues, puis « Voir plus (2) » les montre toutes", async () => {
  for (const [title, abandoned] of Object.entries({ A: 20, B: 25, C: 22, D: 21, E: 24 }))
    await sessions(await exercise(title), { abandoned })
  const short = await page()
  expect([short.rows.map(({ title }) => title).join(""), short.remaining]).toEqual(["BEC", 2])
  const full = await page("?week=2026-11-30&more=1")
  expect([full.rows.length, full.remaining, full.cappedTotal]).toEqual([5, 0, null])
})

check(
  "« Voir plus » s'arrête au plafond et le dit",
  async () => {
    for (const index of range(0, 3)) await sessions(await exercise(`Exercice ${index}`), { abandoned: 20 })
    const { rows, remaining, cappedTotal } = await page("?more=1")
    expect([rows.length, remaining, cappedTotal]).toEqual([2, 0, 3])
  },
  contentsRoutes({ maxRows: 2 }),
)

check("les trois indicateurs et le taux des 30 jours d'avant", async () => {
  const done = await exercise()
  await sessions(done, { completed: 16, abandoned: 4 })
  expect((await page()).previousAbandonmentRate).toBeNull()
  await sessions(done, { completed: 18, abandoned: 2, at: BEFORE })
  await course()
  const { totals, previousAbandonmentRate } = await page()
  expect(totals).toMatchObject({ exercisesDoneEnough: 1, abandonmentRate: 20, lessonsWithoutPractice: 1 })
  expect(previousAbandonmentRate).toBe(10)
})

check("la couverture par niveau et matière, avec les noms du programme dans l'ordre", async () => {
  const third = await create("levels", { name: "3ème", slug: "3eme", position: 3 })
  const last = await create("levels", { name: "Tle", slug: "tle", position: 4 })
  const maths = await create("materials", { name: "Mathématiques", shortname: "Maths", slug: "maths" })
  const svt = await create("materials", { name: "SVT", shortname: "SVT", slug: "svt" })
  const practised = await course({ level_id: third.id, material_id: maths.id })
  await course({ level_id: third.id, material_id: maths.id })
  await course({ level_id: third.id, material_id: svt.id })
  await course({ level_id: last.id, material_id: maths.id })
  await sessions(await exercise("Bilan", practised.id), { completed: 2 })
  const { coverage, labels } = await page()
  expect(coverage).toHaveLength(3)
  expect(coverage).toEqual(
    expect.arrayContaining([
      { level: "3eme", material: "maths", done: 1, published: 2 },
      { level: "3eme", material: "svt", done: 0, published: 1 },
      { level: "tle", material: "maths", done: 0, published: 1 },
    ]),
  )
  expect(labels.levels.map(({ name }) => name)).toEqual(["3ème", "Tle"])
  expect(labels.materials).toEqual(expect.arrayContaining([{ slug: "maths", name: "Maths" }]))
})

check("les 30 jours suivent la semaine choisie", async () => {
  await sessions(await exercise(), { abandoned: 20, at: BEFORE })
  const model = await page("?week=2026-11-02")
  expect([model.from, model.to, model.rows.length]).toEqual(["2026-10-10", "2026-11-08", 1])
})

check("les séances se lisent en 6 requêtes au plus, quel que soit le nombre d'exercices", async () => {
  for (const _ of range(0, 5)) await sessions(await exercise(), { abandoned: 20 })
  const member = await signInAs("team")
  const stats = (await statementsOf(() => member.get(PATH))).filter((sql) => sql.includes("exercise_sessions"))
  expect(stats.length, stats.join("\n")).toBeLessThanOrEqual(6)
  expect(stats.length).toBeGreaterThan(0)
})
