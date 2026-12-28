import { create } from "@lnclass/db/testing"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import { expect } from "vitest"
import { SchoolHealthQuery } from "#server/infrastructure/analytics/queries/school-health-query.ts"
import { check, logEvent, onTestDatabase, sole } from "./support.ts"

onTestDatabase()

const week = new SchoolWeek({ monday: "2026-11-30" })
const START = week.shift(-4)
const rows = () => new SchoolHealthQuery().call({ week })
const assigned = (school_id: number, at = week.sunday) => logEvent("assignment_created", { at, user_id: 5, role: "teacher", school_id })

async function active(on: SchoolWeek, role: string, count: number, school_id: number, classroom_id: number | null = null, first = 1) {
  for (let n = 0; n < count; n++)
    await create("analytics_weekly_actives", { week_start: on.monday, user_id: first + n, role, school_id, classroom_id })
}

check("de 100 à 70 élèves en quatre semaines : à risque, −30 %", async () => {
  const drena = await create("drenas", { name: "Bouaké 1" })
  const school = await create("schools", { name: "Lycée Savane", drena_id: drena.id })
  await active(START, "student", 100, school.id)
  await active(week, "student", 70, school.id)
  await assigned(school.id)
  const row = sole(await rows())
  expect(row).toMatchObject({ schoolId: school.id, publicId: school.public_id, name: "Lycée Savane", drena: "Bouaké 1" })
  expect([row.trend.status, row.trend.change, row.series]).toEqual(["at_risk", -30, [100, 0, 0, 0, 70]])
})

check("triés par risque : à risque, stable, en croissance ; à risque égal la plus forte baisse, puis le nom", async () => {
  const expected: string[] = ["F risque", "D risque", "E risque", "B stable", "A croît"]
  for (const [name, now] of [
    ["A croît", 20],
    ["B stable", 10],
    ["E risque", 5],
    ["D risque", 5],
    ["F risque", 2],
  ] as const) {
    const { id } = await create("schools", { name })
    await assigned(id)
    await active(START, "student", 10, id)
    await active(week, "student", now, id)
  }
  expect((await rows()).map((row) => row.name)).toEqual(expected)
})

check("un devoir de plus de 14 jours rend à risque un établissement qui croît ; au quatorzième jour, non", async () => {
  const { id } = await create("schools")
  await active(START, "student", 10, id)
  await active(week, "student", 20, id)
  await assigned(id, addDays(week.sunday, -14))
  expect(sole(await rows()).trend.status).toBe("at_risk")
  await assigned(id, addDays(week.sunday, -13))
  expect(sole(await rows()).trend.status).toBe("growing")
})

check("enseignants actifs sur rattachés, classes actives sur classes ouvertes", async () => {
  const { id: school_id } = await create("schools")
  const busy = await create("classrooms", { school_id })
  const quiet = await create("classrooms", { school_id })
  await create("classrooms", { school_id, status: "archived" })
  for (let n = 0; n < 2; n++) {
    const teacher = await create("users", { role: "teacher" })
    await create("teacher_schools", { teacher_id: teacher.id, school_id })
  }
  await active(week, "student", 5, school_id, busy.id)
  await active(week, "student", 4, school_id, quiet.id, 100)
  await active(week, "teacher", 1, school_id, null, 900)
  expect(sole(await rows())).toMatchObject({ teachersActive: 1, teachersTotal: 2, classesActive: 1, classesTotal: 2 })
})

check("un établissement sans activité à S-4, à S ni enseignant actif n'est pas listé", async () => {
  await create("schools")
  const { id } = await create("schools")
  await active(week.shift(-2), "student", 8, id)
  expect(await rows()).toEqual([])
})
