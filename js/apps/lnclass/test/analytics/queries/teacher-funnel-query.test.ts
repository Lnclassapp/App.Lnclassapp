import type { EventName } from "@lnclass/domain/analytics/entities/event"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { expect } from "vitest"
import { TeacherFunnelQuery } from "#server/infrastructure/analytics/queries/teacher-funnel-query.ts"
import { check, logEvent, onTestDatabase } from "./support.ts"

onTestDatabase()

/** La cohorte va du 9 novembre au 6 décembre. */
const WEEK = SchoolWeek.containing("2026-11-30")
const SIGNUP = new Date("2026-11-12T09:00:00Z")
const HOUR = 1 / 24
const later = (days: number) => new Date(SIGNUP.getTime() + days * 86_400_000)

const teacher = (id: number, { at = SIGNUP, school_id = 1 as number | null, flow = "standard" } = {}) =>
  logEvent("signup_completed", { at, user_id: id, role: "teacher", school_id, properties: { flow }, dedup_key: `user:${id}` })
const teach = (id: number, name: EventName, at: Date, classroom_id: number | null = null) =>
  logEvent(name, { at, user_id: id, role: "teacher", classroom_id, dedup_key: `${name}:${id}:${classroom_id ?? ""}` })
const students = async (
  classroom_id: number,
  count: number,
  { name = "signup_completed" as EventName, at = later(1), base = 1000 } = {},
) => {
  for (let n = 0; n < count; n++) {
    const user_id = base + classroom_id * 10 + n
    await logEvent(name, { at, user_id, classroom_id, dedup_key: `${name}:${user_id}` })
  }
}
const openClass = async (id: number, classroom_id: number) => {
  await teach(id, "class_created", SIGNUP, classroom_id)
  await teach(id, "class_link_shared", SIGNUP)
}

const funnel = () => new TeacherFunnelQuery().funnel({ week: WEEK })
const step = async (name: string) => (await funnel()).steps.find((row) => row.step === name)
const count = async (name: string) => (await step(name))?.count

check("5 élèves et aucun devoir : la marche 5 est franchie, pas le premier devoir", async () => {
  await teacher(1)
  await teach(1, "class_created", later(HOUR), 11)
  await teach(1, "class_link_shared", later(2 * HOUR), 11)
  await students(11, 5)
  expect((await funnel()).steps.map((row) => [row.step, row.count])).toEqual([
    ["signed_up", 1],
    ["school_joined", 1],
    ["classes_chosen", 1],
    ["link_shared", 1],
    ["students_joined", 1],
    ["first_assignment", 0],
    ["active_class", 0],
  ])
})

check("les instants se comparent à la seconde : une classe créée un peu avant l'inscription, dans la même seconde, compte", async () => {
  await teacher(1, { at: new Date(SIGNUP.getTime() + 500) })
  await teach(1, "class_created", SIGNUP, 11)
  expect(await count("classes_chosen")).toBe(1)
})

check("une marche ne compte que qui a franchi la précédente : un devoir sans classe ne compte pas", async () => {
  await teacher(1)
  await teach(1, "assignment_created", later(HOUR))
  expect(await count("first_assignment")).toBe(0)
})

check("quatre élèves ne suffisent pas ; cinq élèves distincts, toutes classes réunies, oui", async () => {
  await teacher(1)
  await openClass(1, 11)
  await teach(1, "class_created", SIGNUP, 12)
  await students(11, 2)
  await students(12, 2)
  expect(await count("students_joined")).toBe(0)
  await students(12, 1, { base: 5000 })
  expect(await count("students_joined")).toBe(1)
})

check("plus de 14 jours après l'inscription, un fait est ignoré", async () => {
  await teacher(1)
  await teach(1, "class_created", later(15), 11)
  expect(await count("classes_chosen")).toBe(0)
})

check("classe active : 5 élèves distincts avec un exercice terminé ; la médiane est en jours depuis l'inscription", async () => {
  for (const [id, classroom] of [
    [1, 11],
    [2, 12],
  ] as const) {
    await teacher(id)
    await openClass(id, classroom)
    await students(classroom, 5)
    await teach(id, "assignment_created", later(id * 2))
  }
  await students(11, 5, { name: "exercise_completed", at: later(4) })
  expect(await step("active_class")).toEqual({ step: "active_class", count: 1, medianDays: 4, share: 50, conversion: 50 })
  expect((await step("first_assignment"))?.medianDays).toBe(3)
})

check("sans école à l'inscription, la marche école demande un rattachement", async () => {
  for (const id of [1, 2]) await teacher(id, { school_id: null })
  await teach(2, "school_joined", later(HOUR))
  expect([await count("signed_up"), await count("school_joined")]).toEqual([2, 1])
})

check("hors des quatre semaines, une enseignante n'est pas comptée", async () => {
  await teacher(1, { at: new Date("2026-11-02T09:00:00Z") })
  await teacher(2, { at: new Date("2026-12-07T09:00:00Z") })
  expect(await count("signed_up")).toBe(0)
})

check("sans enseignant, chaque part est null, jamais 0 %", async () => {
  const { steps, drops, channels } = await funnel()
  expect(steps).toHaveLength(7)
  expect(steps.every((row) => row.count === 0 && row.share === null)).toBe(true)
  expect([drops, channels]).toEqual([[], []])
})

check("les deux plus grosses pertes d'abord ; une marche sans perte n'en est pas une", async () => {
  for (const id of [1, 2, 3]) await teacher(id)
  await openClass(1, 11)
  await teach(2, "class_created", SIGNUP, 12)
  const { drops } = await funnel()
  expect(drops).toHaveLength(2)
  expect(drops[0]).toEqual({ from: "link_shared", to: "students_joined", lost: 1, rate: 100 })
})

check("les canaux viennent du parcours d'inscription, le plus nombreux d'abord, avec leur part de classes actives", async () => {
  await teacher(1, { flow: "colleague" })
  for (const id of [2, 3]) await teacher(id)
  await openClass(1, 11)
  await students(11, 5)
  await teach(1, "assignment_created", later(1))
  await students(11, 5, { name: "exercise_completed", at: later(2) })
  expect((await funnel()).channels).toEqual([
    { channel: "standard", signups: 2, activeRate: 0 },
    { channel: "colleague", signups: 1, activeRate: 100 },
  ])
})
