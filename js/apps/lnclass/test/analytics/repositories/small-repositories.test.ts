import { type AnalyticsDailyPresencesTable, db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import type { Selectable } from "kysely"
import { afterAll, beforeAll, expect, test } from "vitest"
import { PresenceRepository } from "#server/infrastructure/analytics/repositories/presence-repository.ts"
import { UsageDataEraser } from "#server/infrastructure/analytics/repositories/usage-data-eraser.ts"
import { UserNameRepository } from "#server/infrastructure/analytics/repositories/user-name-repository.ts"
import { WeeklyActivesReadRepository } from "#server/infrastructure/analytics/repositories/weekly-actives-read-repository.ts"
import { logSignup } from "./journal.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

test(
  "prénoms par identifiant : null et inconnus absents",
  inRollback(async () => {
    const student = await create("users", { first_name: "Awa" })
    const repository = new UserNameRepository()
    expect(await repository.firstNames([student.id, null, 0, student.id])).toEqual(new Map([[student.id, "Awa"]]))
    expect(await repository.firstNames([null])).toEqual(new Map())
  }),
)

// Temps passé : 60 s par battement, écart de 50 s, plafond de 86 400 s, une ligne par jour.
const DAY = "2026-12-10"
const T0 = new Date("2026-12-10T09:00:00Z")
const after = (seconds: number) => new Date(T0.getTime() + seconds * 1000)
const presences = () => db().selectFrom("analytics_daily_presences").selectAll().execute()
const beat = (userId: number, seconds: number, day = DAY) => new PresenceRepository().addBeat({ userId, day, at: after(seconds) })

const BEATS: [title: string, seconds: number, counted: boolean, total: number][] = [
  ["60 s plus tard ajoute 60 s", 60, true, 120],
  ["à moins de 50 s du dernier compté n'ajoute rien", 49, false, 60],
  ["à 50 s exactement compte", 50, true, 120],
]
test.for(BEATS)("le premier battement crée la ligne avec 60 s ; un second %s", ([, seconds, counted, total]) =>
  inRollback(async () => {
    const user = await create("users")
    expect(await beat(user.id, 0)).toBe(true)
    expect(await presences()).toMatchObject([{ seconds: 60, last_beat_at: T0 }])
    expect(await beat(user.id, seconds)).toBe(counted)
    expect(await presences()).toMatchObject([{ seconds: total, last_beat_at: counted ? after(seconds) : T0 }])
  })(),
)

test(
  "le total s'arrête à 86 400 s",
  inRollback(async () => {
    const full: Partial<Selectable<AnalyticsDailyPresencesTable>> = { day: DAY, last_beat_at: T0 }
    const { user_id } = await create("analytics_daily_presences", { ...full, seconds: 86_400 })
    expect(await beat(user_id, 120)).toBe(false)
    const other = await create("analytics_daily_presences", { ...full, seconds: 86_390 })
    expect(await beat(other.user_id, 120)).toBe(true)
    expect((await presences()).map((row) => row.seconds)).toEqual([86_400, 86_400])
  }),
)

test(
  "une ligne par utilisateur et par jour",
  inRollback(async () => {
    const [one, two] = [await create("users"), await create("users")]
    await beat(one.id, 0)
    await beat(two.id, 0)
    await beat(one.id, 86_400, "2026-12-11")
    expect(await presences()).toHaveLength(3)
  }),
)

test(
  "l'effacement ne garde rien d'un compte dans les six tables, et tout des autres",
  inRollback(async () => {
    const [one, two] = [await create("users"), await create("users")]
    for (const { id: user_id } of [one, two]) {
      await logSignup(user_id, { at: "2026-12-01" })
      await create("analytics_weekly_actives", { week_start: "2026-11-30", user_id, role: "student" })
      await create("analytics_student_facts", { user_id })
      await create("analytics_teacher_facts", { user_id, active_offsets: [2] })
      await create("analytics_daily_presences", { user_id })
      await create("analytics_user_interviews", { user_id, notes: "à rappeler" })
    }
    expect(await new UsageDataEraser().eraseFor({ userId: one.id })).toBe(true)
    for (const table of [
      "analytics_events",
      "analytics_weekly_actives",
      "analytics_student_facts",
      "analytics_teacher_facts",
      "analytics_daily_presences",
      "analytics_user_interviews",
    ] as const)
      expect([table, await db().selectFrom(table).select("user_id").execute()]).toEqual([table, [{ user_id: two.id }]])
  }),
)

// L'agrégat hebdomadaire des actifs.
const MONDAY = "2026-11-30"
const WEEK = new SchoolWeek({ monday: MONDAY })
const actives = new WeeklyActivesReadRepository()
const weekly = async () => {
  const add = (user_id: number, role: string, given = {}) =>
    create("analytics_weekly_actives", { week_start: MONDAY, user_id, role, ...given })
  await add(1, "student", { school_id: 5, classroom_id: 1 })
  await add(1, "student", { school_id: 5, classroom_id: 2 })
  await add(2, "student", { school_id: 6 })
  await add(3, "teacher", { school_id: 5 })
  await add(1, "student", { week_start: "2026-11-23" })
}

test(
  "élèves et enseignants actifs comptent une fois chacun, au besoin pour une école",
  inRollback(async () => {
    await weekly()
    expect(await actives.learners({ week: WEEK })).toBe(2)
    expect(await actives.learners({ week: WEEK, schoolId: 5 })).toBe(1)
    expect(await actives.teachers({ week: WEEK })).toBe(1)
    expect(await actives.teachers({ week: WEEK, schoolId: 6 })).toBe(0)
  }),
)

test(
  "la série donne une clé par semaine demandée, 0 sans actif",
  inRollback(async () => {
    await weekly()
    expect([...(await actives.series({ role: "student", weeks: [WEEK.previous, WEEK, WEEK.shift(1)] }))]).toEqual([
      ["2026-11-23", 1],
      [MONDAY, 2],
      ["2026-12-07", 0],
    ])
    expect(await actives.series({ role: "teacher", weeks: [WEEK] })).toEqual(new Map([[MONDAY, 1]]))
    expect(await actives.series({ role: "teacher", weeks: [] })).toEqual(new Map())
  }),
)

test(
  "agrégé jusqu'au lendemain du dernier compte quotidien, null sans aucun",
  inRollback(async () => {
    expect(await actives.rolledUpAt()).toBeNull()
    await create("analytics_daily_counts", { day: "2026-12-08", name: "active_day" })
    expect(await actives.rolledUpAt()).toEqual(new Date("2026-12-09T00:00:00Z"))
  }),
)
