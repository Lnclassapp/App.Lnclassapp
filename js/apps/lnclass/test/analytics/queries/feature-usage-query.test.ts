import { create } from "@lnclass/db/testing"
import type { EventName } from "@lnclass/domain/analytics/entities/event"
import { Feature } from "@lnclass/domain/analytics/entities/feature"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { FeatureUsageQuery } from "#server/infrastructure/analytics/queries/feature-usage-query.ts"
import { check, logEvent, onTestDatabase } from "./support.ts"

onTestDatabase()

const WEEK = SchoolWeek.containing("2026-11-30")
const MONDAY = WEEK.monday
const TO = WEEK.sunday
const FROM = addDays(TO, -29)
const query = new FeatureUsageQuery()

type Segment = "students" | "teachers"
const active = (user_id: number, week_start: CalendarDate = MONDAY, role = "student") =>
  create("analytics_weekly_actives", { week_start, user_id, role })
const activeUpTo = async (count: number) => {
  for (let id = 1; id <= count; id++) await active(id)
}
const use = (user_id: number, name: EventName, on: CalendarDate, role = "student") => logEvent(name, { at: on, user_id, role })
const useAll = async (name: EventName, uses: readonly (readonly [number, CalendarDate])[]) => {
  for (const [id, on] of uses) await use(id, name, on)
}
const adoption = (segment: Segment = "students", from = FROM) => query.adoption({ segment, from, to: TO })
const retention = (segment: Segment = "students") => query.retentionS4({ segment, week: WEEK })
const monday = (days: number) => addDays(MONDAY, days)

check("chaque fonctionnalité a une réponse, sans donnée quand personne n'est actif", async () => {
  const result = await adoption()
  expect(Object.keys(result)).toEqual([...Feature.ALL])
  expect(result.assignments).toEqual({ users: 0, base: 0, activeDays: null })
})

check("l'adoption compte les élèves actifs qui ont utilisé, la base est tous les actifs", async () => {
  await activeUpTo(4)
  await use(1, "exercise_completed", MONDAY)
  await use(2, "exercise_started", monday(1))
  const { practice, assignments } = await adoption()
  expect([practice.users, practice.base, assignments.users, assignments.base]).toEqual([2, 4, 0, 4])
})

check("deux événements d'une même fonctionnalité : une personne, et des jours distincts", async () => {
  await activeUpTo(2)
  await use(1, "exercise_started", MONDAY)
  await useAll("exercise_completed", [
    [1, MONDAY],
    [1, monday(2)],
  ])
  await use(2, "correction_opened", monday(3))
  expect((await adoption()).practice).toMatchObject({ users: 2, activeDays: 1.5 })
})

check("les jours par personne sont ramenés à 30 jours sur une période plus courte", async () => {
  await active(1)
  await useAll("exercise_started", [
    [1, MONDAY],
    [1, monday(1)],
  ])
  expect((await adoption("students", addDays(TO, -14))).practice.activeDays).toBe(4)
})

check("les bornes de la période sont incluses, la veille et le lendemain non", async () => {
  await activeUpTo(4)
  await useAll("exercise_started", [
    [1, FROM],
    [2, TO],
    [3, addDays(FROM, -1)],
    [4, addDays(TO, 1)],
  ])
  expect((await adoption()).practice.users).toBe(2)
})

check("un compte actif hors des semaines de la période n'est ni dans la base ni dans les usages", async () => {
  await active(1, monday(-35))
  await active(2)
  await useAll("exercise_started", [
    [1, MONDAY],
    [2, MONDAY],
  ])
  expect((await adoption()).practice).toMatchObject({ users: 1, base: 1 })
})

check("la base couvre les semaines qui touchent la période, celle du premier jour comprise", async () => {
  await active(1, "2026-11-02")
  await use(1, "exercise_started", FROM)
  expect((await adoption()).practice).toEqual({ users: 1, base: 1, activeDays: 1 })
})

check("l'autre rôle et les événements qui ne sont pas un usage sont ignorés", async () => {
  await active(1)
  await active(10, MONDAY, "teacher")
  await use(10, "assignment_created", MONDAY, "teacher")
  await use(1, "study_room_reported", MONDAY)
  await use(1, "push_sent", MONDAY)
  const { assignments, study_rooms, notifications, practice } = await adoption()
  expect([assignments.users, study_rooms.users, notifications.users, practice.base]).toEqual([0, 0, 0, 1])
})

check("le segment enseignant lit les enseignants", async () => {
  await active(1)
  for (const id of [10, 11]) await active(id, MONDAY, "teacher")
  await use(10, "assignment_created", MONDAY, "teacher")
  await use(1, "exercise_started", MONDAY)
  const result = await adoption("teachers")
  expect(result.assignments).toEqual({ users: 1, base: 2, activeDays: 1 })
  expect(result.practice.users).toBe(0)
})

check("un segment inconnu est refusé, en adoption comme en rétention", async () => {
  await expect(adoption("parents" as Segment)).rejects.toThrow()
  await expect(retention("parents" as Segment)).rejects.toThrow()
})

check("rétention S+4 : 2 des 4 utilisateurs de la semaine S-4 reviennent à la semaine S", async () => {
  await useAll("revision_sheet_opened", [
    [1, monday(-28)],
    [2, monday(-28)],
    [3, monday(-28)],
    [4, monday(-28)],
    [1, MONDAY],
    [5, MONDAY],
  ])
  await use(2, "notion_practice_started", TO)
  expect((await retention()).revision_sheets).toBe(50)
})

check("rétention S+4 vide quand personne n'utilisait quatre semaines avant, jamais 0", async () => {
  await useAll("exercise_started", [
    [1, MONDAY],
    [2, monday(-21)],
  ])
  const result = await retention()
  expect(Object.keys(result)).toEqual([...Feature.ALL])
  expect([result.practice, result.assignments]).toEqual([null, null])
})

check("rétention S+4 : toute la semaine S-4, du lundi au dimanche, et rien des semaines voisines", async () => {
  await useAll("exercise_started", [
    [1, monday(-28)],
    [2, monday(-22)],
    [3, monday(-29)],
    [4, monday(-21)],
    [1, MONDAY],
    [2, MONDAY],
  ])
  expect((await retention()).practice).toBe(100)
})

check("rétention S+4 : revenir avant la semaine S ne suffit pas", async () => {
  await useAll("exercise_started", [
    [1, monday(-28)],
    [1, monday(-14)],
  ])
  expect((await retention()).practice).toBe(0)
})

check("rétention S+4 des enseignants : eux seuls", async () => {
  for (const on of [monday(-28), MONDAY]) await use(10, "assignment_created", on, "teacher")
  await use(1, "assignment_created", monday(-28))
  const { assignments, practice } = await retention("teachers")
  expect([assignments, practice]).toEqual([100, null])
})

const click = (feature: string, given: { user_id?: number; visitor_id?: string; role?: string; on?: CalendarDate }) =>
  create("analytics_events", {
    name: "feature_interest",
    user_id: given.user_id ?? null,
    visitor_id: given.visitor_id ?? null,
    role: given.role ?? "student",
    occurred_on: given.on ?? MONDAY,
    occurred_at: new Date(`${given.on ?? MONDAY}T12:00:00Z`),
    properties: JSON.stringify({ feature }),
  })
const interest = () => query.interest({ from: FROM, to: TO })

check("portes : 0 sans clic, chaque porte de la liste fermée a sa réponse", async () => {
  expect(Object.entries(await interest())).toEqual([
    ["subscribe", 0],
    ["littera", 0],
    ["composa", 0],
    ["homework_ci", 0],
  ])
})

check("une porte compte des comptes : deux clics du même compte n'en font qu'un", async () => {
  await click("subscribe", { user_id: 1 })
  await click("subscribe", { user_id: 1, on: monday(1) })
  await click("subscribe", { user_id: 2, role: "teacher" })
  await click("littera", { user_id: 3 })
  expect(Object.values(await interest())).toEqual([2, 1, 0, 0])
})

check("un clic sans compte compte par visiteur, bornes incluses", async () => {
  await click("composa", { visitor_id: crypto.randomUUID() })
  for (const [user_id, on] of [
    [1, FROM],
    [2, TO],
    [3, addDays(FROM, -1)],
    [4, addDays(TO, 1)],
  ] as const)
    await click("composa", { user_id, on })
  expect((await interest()).composa).toBe(3)
})

check("une porte hors de la liste fermée est ignorée", async () => {
  await click("Texte libre", { user_id: 1 })
  expect(Object.values(await interest())).toEqual([0, 0, 0, 0])
})
