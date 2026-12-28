import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { afterAll, beforeAll, expect, test } from "vitest"
import { CockpitReadRepository } from "#server/infrastructure/analytics/repositories/cockpit-read-repository.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const MONDAY = "2026-11-30"
const week = new SchoolWeek({ monday: MONDAY })
const day = (days: number) => addDays(MONDAY, days)
const repository = new CockpitReadRepository()
const fact = (user_id: number, signed_up_on: CalendarDate, activated = false) =>
  create("analytics_student_facts", { user_id, signed_up_on, signed_up_at: startOfDay(signed_up_on), activated })
const active = (user_id: number, week_start: CalendarDate, classroom_id: number | null = null, role = "student") =>
  create("analytics_weekly_actives", { week_start, user_id, role, classroom_id })

test(
  "l'activation compte les inscrits de chaque semaine et ceux qui sont activés, zéro sans inscrit",
  inRollback(async () => {
    expect(await repository.activation({ weeks: [week] })).toEqual(new Map([[MONDAY, { signups: 0, activated: 0 }]]))
    await fact(1, MONDAY, true)
    await fact(2, day(6))
    await fact(3, day(-1), true)
    await fact(4, day(7), true)
    expect([...(await repository.activation({ weeks: [week.previous, week] }))]).toEqual([
      [day(-7), { signups: 1, activated: 1 }],
      [MONDAY, { signups: 2, activated: 1 }],
    ])
  }),
)

test(
  "la rétention lit la cohorte de la semaine précédente et ses actifs de la semaine, une fois chacun",
  inRollback(async () => {
    for (const id of [1, 2, 3]) await fact(id, day(-3))
    await fact(4, MONDAY)
    await active(1, MONDAY, 1)
    await active(1, MONDAY, 2)
    await active(2, day(-7))
    await active(4, MONDAY, null, "teacher")
    expect(await repository.retention({ weeks: [week] })).toEqual(new Map([[MONDAY, { cohort: 3, retained: 1 }]]))
  }),
)

test(
  "une classe active a au moins cinq élèves, chacun compté une fois",
  inRollback(async () => {
    for (let n = 0; n < 6; n++) await active(n + 1, MONDAY, 10)
    for (let n = 0; n < 4; n++) await active(n + 20, MONDAY, 11)
    for (let n = 0; n < 5; n++) await active(n + 30, day(-7), 12)
    await active(99, MONDAY)
    expect(await repository.activeClasses({ weeks: [week, week.previous] })).toEqual(
      new Map([
        [MONDAY, 1],
        [day(-7), 1],
      ]),
    )
    expect(await repository.activeClasses({ weeks: [week.shift(1)] })).toEqual(new Map([[day(7), 0]]))
  }),
)

test(
  "les entrées de la semaine : inscrits par source et cartes activées, vides sans compte quotidien",
  inRollback(async () => {
    expect(await repository.inflow({ week })).toEqual({ sources: [], cardsActivated: 0 })
    const counts: [string, number, string | null, number][] = [
      ["signup_completed", 0, "whatsapp", 4],
      ["signup_completed", 3, "whatsapp", 3],
      ["signup_completed", 3, null, 2],
      ["signup_completed", 7, "ecole", 9],
      ["card_activated", 1, null, 5],
      ["exercise_completed", 1, null, 50],
    ]
    for (const [name, days, source, events] of counts)
      await create("analytics_daily_counts", { day: day(days), name, source, role: "student", events })
    expect(await repository.inflow({ week })).toEqual({
      sources: [
        { source: "whatsapp", count: 7 },
        { source: "direct", count: 2 },
      ],
      cardsActivated: 5,
    })
  }),
)
