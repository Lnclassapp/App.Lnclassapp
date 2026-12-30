import { create, nextNumber } from "@lnclass/db/testing"
import { addDays, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { ContentStatsQuery } from "#server/infrastructure/analytics/queries/content-stats-query.ts"
import { check, onTestDatabase, sole, statementsOf } from "./support.ts"

onTestDatabase()

// Seuils éprouvés aux bornes : 19 et 20 séances, 30 % de bonnes réponses, 30 % d'abandon.
const FROM = "2026-11-07"
const TO = "2026-12-06"
const PERIOD = { from: FROM, to: TO }
const INSIDE = new Date("2026-11-20T10:00:00Z")

type Course = Parameters<typeof create<"courses">>[1]
const course = (given: Course = {}) => create("courses", { status: "published", ...given })
const exercise = async (title = "Exercice", { course_id, status = "published" }: { course_id?: number; status?: string } = {}) =>
  create("exercises", { title, status, position: nextNumber(), course_id: course_id ?? (await course()).id })

type Sessions = { completed?: number; abandoned?: number; score?: number; answered?: number; correct?: number; at?: Date }
/** `completed` séances terminées et `abandoned` séances abandonnées, d'un même élève. */
async function sessions({ id }: { id: number }, given: Sessions) {
  const { completed = 0, abandoned = 0, score = 80, answered = 10, correct = 8, at = INSIDE } = given
  const student_id = (await create("users")).id
  const base = { student_id, exercise_id: id, question_count: Math.max(answered, 10), started_at: at }
  for (let n = 0; n < completed; n++)
    await create("exercise_sessions", {
      ...base,
      status: "completed",
      answered_count: answered,
      correct_count: correct,
      progress_percent: 100,
      score_percent: score,
      completed_at: at,
    })
  for (let n = 0; n < abandoned; n++) await create("exercise_sessions", { ...base, status: "abandoned" })
}

const weak = (limit = 50) => new ContentStatsQuery().weakExercises({ ...PERIOD, limit })
const weakIds = async () => (await weak()).rows.map((row) => row.exerciseId)
const totals = () => new ContentStatsQuery().totals(PERIOD)
const coverage = () => new ContentStatsQuery().coverage(PERIOD)

check("un exercice fait 19 fois n'est pas jugé, fait 20 fois il l'est", async () => {
  await sessions(await exercise(), { abandoned: 19 })
  const enough = await exercise()
  await sessions(enough, { abandoned: 20 })
  expect([await weakIds(), (await weak()).total]).toEqual([[enough.public_id], 1])
})

check("30 % de bonnes réponses tout juste n'est pas faible, 29 % l'est", async () => {
  await sessions(await exercise(), { completed: 20, answered: 10, correct: 3 })
  const under = await exercise()
  await sessions(under, { completed: 20, answered: 100, correct: 29 })
  const row = sole((await weak()).rows)
  expect(row.exerciseId).toBe(under.public_id)
  expect(row.correctRate).toBeCloseTo(29)
})

check("30 % d'abandon tout juste n'est pas faible, 35 % l'est", async () => {
  await sessions(await exercise(), { completed: 14, abandoned: 6 })
  const over = await exercise()
  await sessions(over, { completed: 13, abandoned: 7 })
  const row = sole((await weak()).rows)
  expect(row).toMatchObject({ exerciseId: over.public_id, sessions: 20 })
  expect(row.abandonmentRate).toBeCloseTo(35)
})

check("une ligne porte le titre, les séances, les deux taux et les séances perdues", async () => {
  const one = await exercise("Calcul intégral")
  await sessions(one, { completed: 10, score: 20, answered: 10, correct: 2 })
  await sessions(one, { completed: 3, score: 90, answered: 10, correct: 9 })
  await sessions(one, { abandoned: 7 })
  const row = sole((await weak()).rows)
  expect(row).toMatchObject({ exerciseId: one.public_id, title: "Calcul intégral", sessions: 20, lostSessions: 17 })
  expect(row.correctRate).toBeCloseTo(4700 / 130)
  expect(row.abandonmentRate).toBeCloseTo(35)
})

check("sans aucune réponse, pas de taux de réussite : faible par son abandon", async () => {
  await sessions(await exercise(), { abandoned: 20 })
  expect(sole((await weak()).rows)).toMatchObject({ correctRate: null, abandonmentRate: 100 })
})

check("triées par séances perdues puis limitées ; le total compte toutes les lignes", async () => {
  const [small, big, middle] = [await exercise("Petit"), await exercise("Grand"), await exercise("Moyen")]
  for (const [one, abandoned] of [
    [small, 20],
    [big, 25],
    [middle, 22],
  ] as const)
    await sessions(one, { abandoned })
  const result = await weak(2)
  expect(result.rows.map((row) => row.exerciseId)).toEqual([big.public_id, middle.public_id])
  expect(result.total).toBe(3)
})

check("brouillon, séance ouverte et séance hors période ne comptent pas", async () => {
  await sessions(await exercise("Brouillon", { status: "draft" }), { abandoned: 20 })
  const open = await exercise()
  await sessions(open, { abandoned: 19 })
  await create("exercise_sessions", { exercise_id: open.id, status: "started", question_count: 10, started_at: INSIDE })
  await sessions(await exercise(), { abandoned: 20, at: new Date(startOfDay(FROM).getTime() - 1000) })
  await sessions(await exercise(), { abandoned: 20, at: startOfDay(addDays(TO, 1)) })
  expect(await weak()).toEqual({ rows: [], total: 0 })
})

check("la première et la dernière seconde de la période sont dedans", async () => {
  const [first, last] = [await exercise(), await exercise()]
  await sessions(first, { abandoned: 20, at: startOfDay(FROM) })
  await sessions(last, { abandoned: 20, at: new Date(`${TO}T23:59:59.999Z`) })
  expect((await weakIds()).sort()).toEqual([first.public_id, last.public_id].sort())
})

check("totaux : exercices faits 20 fois, abandon toutes séances réunies, leçons jamais pratiquées", async () => {
  await sessions(await exercise(), { completed: 15, abandoned: 5 })
  await sessions(await exercise(), { completed: 10, abandoned: 10 })
  await sessions(await exercise(), { completed: 5 })
  const result = await totals()
  expect(result.exercisesDoneEnough).toBe(2)
  expect(result.abandonmentRate).toBeCloseTo(1500 / 45)
})

check("totaux sans séance close : null, pas 0 %", async () => {
  await exercise()
  expect(await totals()).toEqual({ exercisesDoneEnough: 0, abandonmentRate: null, lessonsWithoutPractice: 1 })
})

check("une leçon publiée sans séance terminée est sans pratique ; un brouillon ne compte pas, un abandon ne suffit pas", async () => {
  const practised = await exercise()
  await course({ status: "draft" })
  await course()
  await sessions(practised, { abandoned: 3 })
  expect((await totals()).lessonsWithoutPractice).toBe(2)
  await sessions(practised, { completed: 1 })
  expect((await totals()).lessonsWithoutPractice).toBe(1)
})

check("couverture par niveau et matière : leçons publiées dont un exercice a été terminé", async () => {
  const level = await create("levels", { name: "3ème", position: 5 })
  const other = await create("levels", { name: "2nde", position: 6 })
  const maths = await create("materials", { name: "Mathématiques", shortname: "Maths", position: 1 })
  const french = await create("materials", { name: "Français", shortname: "Français", position: 2 })
  const practised = await course({ level_id: level.id, material_id: maths.id })
  await course({ level_id: level.id, material_id: maths.id })
  await course({ level_id: level.id, material_id: french.id })
  await course({ level_id: level.id, material_id: french.id, status: "draft" })
  await course({ level_id: other.id, material_id: french.id })
  for (const completed of [2, 1]) await sessions(await exercise("Exercice", { course_id: practised.id }), { completed })
  expect(await coverage()).toEqual([
    { level: level.slug, material: maths.slug, done: 1, published: 2 },
    { level: level.slug, material: french.slug, done: 0, published: 1 },
    { level: other.slug, material: french.slug, done: 0, published: 1 },
  ])
})

check("les en-têtes donnent niveaux et matières dans l'ordre du programme, sans position en dernier", async () => {
  const high = await create("levels", { name: "Tle", position: 9001 })
  const low = await create("levels", { name: "6ème", position: 9000 })
  const unknown = await create("materials", { name: "Zèbre", shortname: "Zèbre", position: null })
  const maths = await create("materials", { name: "Mathématiques", shortname: "Maths", position: 1 })
  const { levels, materials } = await new ContentStatsQuery().labels()
  expect(levels.slice(-2)).toEqual([
    { slug: low.slug, name: "6ème" },
    { slug: high.slug, name: "Tle" },
  ])
  expect(materials).toContainEqual({ slug: maths.slug, name: "Maths" })
  expect(materials.at(-1)).toEqual({ slug: unknown.slug, name: "Zèbre" })
})

check("la couverture est lue une seule fois par query, et chaque lecture tient en une ou deux requêtes", async () => {
  for (let n = 0; n < 5; n++) await sessions(await exercise(), { abandoned: 20 })
  const query = new ContentStatsQuery()
  const cost = async (work: () => Promise<unknown>) => (await statementsOf(work)).length
  expect(await cost(async () => [await query.coverage(PERIOD), await query.coverage(PERIOD)])).toBe(1)
  expect(await cost(() => query.totals(PERIOD))).toBe(1)
  expect([await cost(() => weak()), await cost(coverage), await cost(totals)]).toEqual([1, 1, 2])
})
