import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { failure } from "@lnclass/domain/shared/result"
import pg from "pg"
import { expect, it, vi } from "vitest"
import type { DashboardModel } from "#contracts/teams/dashboards.ts"
import dashboards from "#server/api/teams/dashboards.routes.ts"
import { RollupWeeklyActives } from "#server/infrastructure/analytics/queries/rollup-weekly-actives.ts"
import { CockpitReadRepository } from "#server/infrastructure/analytics/repositories/cockpit-read-repository.ts"
import { statementsOf } from "../../../analytics/queries/support.ts"
import { logEvent } from "../../../analytics/repositories/journal.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { actives, MONDAY, onCockpitDay, range, read, studentFact } from "./cockpit/support.ts"

withDatabase()
onCockpitDay()
testApp(dashboards)

const PATH = "/api/teams/dashboard"
type Shown = Extract<DashboardModel, { failed: false }>

const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
const monday = (offset: number) => addDays(MONDAY, offset * 7)
/** `count` élèves actifs la semaine décalée de `offset`. */
const learners = (count: number, offset = 0) => actives(count, { week_start: monday(offset), first: (offset + 100) * 1000 })
const teachers = (now: number, before: number) =>
  Promise.all([actives(now, { role: "teacher", first: 50_000 }), actives(before, { role: "teacher", first: 60_000, week_start: monday(-1) })])
const summary = async (query = "") => (await read<Shown>(`${PATH}${query}`)).summary
const signups = (source: string | null, events: number) =>
  create("analytics_daily_counts", { day: addDays(MONDAY, 1), name: "signup_completed", role: "student", source, events })

check("hors de l'équipe la page n'existe pas ; un visiteur va à la connexion", () =>
  expectRights(`GET ${PATH}`, { visitor: 401, student: 404, teacher: 404, school_admin: 404, team: 200 }),
)

check("chaque sous-rôle de l'équipe lit le Cockpit", async () => {
  for (const team_role of ["admin", "content", "field"]) {
    const reply = await (await signInAs("team", { team_role })).get(PATH)
    expect(reply.status, team_role).toBe(200)
  }
})

check("un compte désactivé après sa connexion, ou sans second facteur vérifié, ne lit rien", async () => {
  const member = await signInAs("team")
  await db().updateTable("users").set({ anonymized_at: new Date() }).where("id", "=", member.user.id).execute()
  const gone = await member.get(PATH)
  expect(gone.status).not.toBe(200)
  expect(gone.json).not.toHaveProperty("summary")

  const unverified = await (await signInAs("team", {}, { isVerified: false })).get(PATH)
  expect(unverified.json).toEqual({ redirect: expect.stringContaining("/second-factor") })
})

check("les élèves de la semaine, une fois chacun : dimanche 23:59 compris, lundi suivant exclu", async () => {
  for (const [user_id, at] of [
    [1, "2026-12-01T09:00:00Z"],
    [1, "2026-12-03T09:00:00Z"],
    [2, "2026-12-06T23:59:00Z"],
    [3, "2026-11-30T00:00:00Z"],
    [4, "2026-12-07T00:00:00Z"],
  ] as const)
    await logEvent("exercise_completed", { at: new Date(at), user_id, dedup_key: `ex:${user_id}:${at}` })
  const week = new SchoolWeek({ monday: MONDAY })
  await new RollupWeeklyActives().call({ weeks: [week, week.shift(1)] })
  const model = await read<Shown>(PATH)
  expect(model.summary.learners).toBe(3)
  expect(model.week).toBe(MONDAY)
})

check("120 puis 132 élèves : les deux valeurs, la série des 12 semaines, la croissance de 10 %", async () => {
  await learners(120, -1)
  await learners(132)
  const read = await summary()
  expect(read).toMatchObject({ learners: 132, previousLearners: 120, goal: null })
  expect(read.growth).toBeCloseTo(10)
  expect(read.series).toEqual([...Array(10).fill(null), 120, 132])
})

check("une semaine sans exercice vaut null, jamais 0", async () => {
  await learners(120, -1)
  expect((await summary()).learners).toBeNull()
})

check("l'objectif : 126 après 120 élèves, il en manque 26 ; rien avant 4 semaines mesurées", async () => {
  await learners(120, -1)
  await learners(100)
  expect((await summary()).goal).toBeNull()
  for (const offset of [-5, -4, -3]) await learners(100, offset)
  expect((await summary()).goal).toEqual({ target: 126, missing: 26 })
})

check("une semaine de vacances est marquée, et sautée par la comparaison et la croissance", async () => {
  await create("school_holidays", { starts_on: monday(-1), ends_on: addDays(monday(-1), 6), label: "Toussaint" })
  await learners(100, -2)
  await learners(5, -1)
  await learners(110)
  const model = await read<Shown>(PATH)
  expect(model.weeks.filter(({ isHoliday }) => isHoliday)).toEqual([{ monday: monday(-1), isHoliday: true }])
  expect(model.summary.previousLearners).toBe(100)
  expect(model.summary.growth).toBeCloseTo(10)
})

check("la semaine vient de l'adresse ; inconnue, c'est la dernière close", async () => {
  await learners(50, -2)
  await learners(70)
  expect((await summary("?week=2026-11-16")).learners).toBe(50)
  expect((await summary("?week=nonsense")).learners).toBe(70)
})

check("les quatre leviers : valeur, semaine d'avant, part des activés", async () => {
  await teachers(164, 158)
  await actives(6, { classroom_id: 9001, first: 70_000 })
  await studentFact(1, MONDAY, { activated: true })
  await studentFact(2, MONDAY)
  expect((await summary()).levers).toMatchObject({
    activated: { value: 1, share: 50 },
    teachers: { value: 164, previous: 158 },
    classes: { value: 1 },
    retention: { value: null },
  })
})

check("ce qui a bougé : rien par défaut, puis les leviers au-delà de 10 %", async () => {
  expect((await summary()).movements).toEqual([])
  await teachers(150, 100)
  const { movements } = await summary()
  expect(movements).toHaveLength(1)
  expect(movements[0]).toMatchObject({ key: "teachers", direction: "up", points: null })
})

check("la rétention bouge en points : 80 % puis 40 %", async () => {
  // Inscrits la semaine d'avant, 10 élèves dont 4 actifs en S ; la semaine encore avant, 10 dont 8.
  for (const [signedUp, first, retained] of [
    [addDays(MONDAY, -6), 1, 4],
    [addDays(MONDAY, -13), 11, 8],
  ] as const) {
    for (const index of range(0, 10)) await studentFact(first + index, signedUp)
    await actives(retained, { week_start: addDays(signedUp, 6), first })
  }
  const { levers, movements } = await summary()
  expect(levers.retention).toEqual({ value: 40, previous: 80 })
  expect(movements).toMatchObject([{ key: "retention", direction: "down", points: -40 }])
})

check("les sources, de la plus fréquente à la moins fréquente, et les cartes activées", async () => {
  await signups("whatsapp", 9)
  await signups("ecole", 5)
  await signups("tiktok", 3)
  await signups(null, 2)
  await create("analytics_daily_counts", { day: addDays(MONDAY, 2), name: "card_activated", events: 4 })
  const { sources, cardsActivated } = await summary()
  expect(sources.map(({ count }) => count)).toEqual([9, 5, 3, 2])
  expect(sources[0]?.source).toBe("whatsapp")
  expect(cardsActivated).toBe(4)
})

check("une lecture en échec répond 500 mais garde le cadre de la page", async () => {
  vi.spyOn(CockpitReadRepository.prototype, "activated").mockRejectedValue(new pg.DatabaseError("boom", 4, "error"))
  const model = await read<DashboardModel>(PATH, 500)
  expect(model).toMatchObject({ failed: true, week: MONDAY })
  expect(model.weeks).toHaveLength(12)
  expect(model).not.toHaveProperty("summary")
})

check("un refus de la policy est une page introuvable", async () => {
  vi.spyOn(ReadCockpitPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
  await read(PATH, 404)
})

check("la page fait 12 requêtes au plus", async () => {
  await learners(120, -1)
  await learners(132)
  const member = await signInAs("team")
  const statements = await statementsOf(() => member.get(PATH))
  expect(statements.length, statements.join("\n")).toBeLessThanOrEqual(12)
  expect(statements.length).toBeGreaterThan(3)
})
