import { jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Feature } from "@lnclass/domain/analytics/entities/feature"
import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { failure } from "@lnclass/domain/shared/result"
import pg from "pg"
import { expect, it, vi } from "vitest"
import type { FeaturesModel } from "#contracts/teams/cockpit/features.ts"
import features from "#server/api/teams/cockpit/features.routes.ts"
import { FeatureUsageReadRepository } from "#server/infrastructure/analytics/repositories/feature-usage-read-repository.ts"
import { statementsOf } from "../../../../analytics/queries/support.ts"
import { signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { actives, MONDAY, onCockpitDay, range, read, use } from "./support.ts"

withDatabase()
onCockpitDay()
testApp(features)

const PATH = "/api/teams/dashboard/features"
type Shown = Extract<FeaturesModel, { failed: false }>
const check = (title: string, body: () => Promise<void>) => it(title, inRollback(body))
const usage = async (query = "") => (await read<Shown>(`${PATH}${query}`)).usage
const row = async (feature: string, query = "") => (await usage(query)).rows.find((one) => one.feature === feature)

/** 40 élèves actifs ; 20 s'entraînent cette semaine ; des 10 qui le faisaient déjà à S-4, 5 reviennent : Cœur. */
async function corePractice() {
  await actives(40)
  for (const n of range(0, 20)) await use(1000 + n, "exercise_started", addDays(MONDAY, n % 3))
  for (const n of range(15, 25)) await use(1000 + n, "exercise_started", addDays(MONDAY, -28))
}

check("sans compte actif la base vaut 0, les portes restent listées", async () => {
  const { base, doors } = await usage()
  expect(base).toBe(0)
  expect(doors.map(({ count }) => count)).toEqual([0, 0, 0, 0])
})

check("chaque fonctionnalité : adoption, jours par mois, rétention S+4 et verdict du domaine", async () => {
  await corePractice()
  for (const id of [1000, 1001]) await use(id, "exercise_completed", addDays(MONDAY, 3))
  const { base, from, to, rows } = await usage()
  expect([base, from, to]).toEqual([40, "2026-11-07", "2026-12-06"])
  expect(rows.map(({ feature }) => feature)).toEqual([...Feature.ALL])
  const practice = rows.find(({ feature }) => feature === "practice")
  expect(practice).toMatchObject({ adoption: 50, retention: 50, verdict: "core" })
  expect(practice?.activeDays).toBeCloseTo(1.1)
})

check("une fonctionnalité que personne n'ouvre : 0 % d'adoption, ni jours ni rétention, trop tôt", async () => {
  await actives(40)
  expect(await row("revision_sheets")).toMatchObject({ adoption: 0, activeDays: null, retention: null, verdict: "too_early" })
})

check("sous la base minimale, l'adoption se lit mais le verdict est « trop tôt »", async () => {
  await actives(5)
  for (const id of [1000, 1001]) await use(id, "revision_sheet_opened", MONDAY)
  expect(await row("revision_sheets")).toMatchObject({ adoption: 40, verdict: "too_early" })
})

check("retient mais peu utilisée : pousser ; ne retient pas : améliorer", async () => {
  await actives(40)
  for (const n of range(0, 10)) {
    await use(1000 + n, "revision_sheet_opened", addDays(MONDAY, -28))
    await use(1000 + n, "offline_copy_downloaded", addDays(MONDAY, -28))
  }
  for (const n of range(0, 4)) await use(1000 + n, "revision_sheet_opened", MONDAY)
  await use(1000, "offline_copy_downloaded", MONDAY)
  for (const n of range(20, 40)) await use(1000 + n, "offline_copy_synced", MONDAY)
  expect((await row("revision_sheets"))?.verdict).toBe("push")
  expect((await row("offline_copies"))?.verdict).toBe("improve")
})

check("les enseignants se lisent sur leur seul rôle", async () => {
  await actives(40, { role: "teacher", first: 5000 })
  for (const n of range(0, 10)) await use(5000 + n, "assignment_created", addDays(MONDAY, n % 5), "teacher")
  await actives(40)
  for (const n of range(0, 30)) await use(1000 + n, "exercise_started", MONDAY)
  expect((await row("assignments", "?population=teachers"))?.adoption).toBe(25)
  expect((await row("practice", "?population=teachers"))?.adoption).toBe(0)
})

check("les élèves par défaut, comme pour une population inconnue ou en tableau", async () => {
  for (const query of ["", "?population=parents", "?population[]=teachers", "?population[a]=1"])
    expect((await read<FeaturesModel>(`${PATH}${query}`)).population, query).toBe("students")
})

check("30 jours qui finissent le dimanche de la semaine choisie", async () => {
  await actives(40)
  for (const [index, days] of [6, 7, -23, -24].entries()) await use(1000 + index, "exercise_started", addDays(MONDAY, days))
  expect((await row("practice"))?.adoption).toBe(5)
})

check("une porte compte les comptes de tous les rôles", async () => {
  for (const [user_id, role, feature] of [
    [1, "student", "subscribe"],
    [2, "teacher", "subscribe"],
    [2, "teacher", "littera"],
  ] as const)
    await create("analytics_events", {
      name: "feature_interest",
      user_id,
      role,
      occurred_at: new Date(`${MONDAY}T09:00:00Z`),
      occurred_on: MONDAY,
      properties: jsonb({ feature }),
    })
  const { doors } = await usage()
  expect(Object.fromEntries(doors.map(({ door, count }) => [door, count]))).toMatchObject({ subscribe: 2, littera: 1, composa: 0 })
  expect(doors).toHaveLength(4)
})

check("une lecture en échec répond 500 mais garde le cadre de la page", async () => {
  vi.spyOn(FeatureUsageReadRepository.prototype, "adoption").mockRejectedValue(new pg.DatabaseError("boom", 4, "error"))
  const model = await read<FeaturesModel>(`${PATH}?population=teachers`, 500)
  expect(model).toMatchObject({ failed: true, week: MONDAY, population: "teachers" })
  expect(model).not.toHaveProperty("usage")
})

check("un refus de la policy est une page introuvable", async () => {
  vi.spyOn(ReadCockpitPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
  await read(PATH, 404)
})

check("la page fait 12 requêtes au plus", async () => {
  await corePractice()
  const member = await signInAs("team")
  const statements = await statementsOf(() => member.get(PATH))
  expect(statements.length, statements.join("\n")).toBeLessThanOrEqual(12)
  expect(statements.length).toBeGreaterThan(3)
})
