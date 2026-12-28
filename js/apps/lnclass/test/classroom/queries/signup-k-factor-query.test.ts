import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { SignupKFactorQuery } from "#server/infrastructure/classroom/queries/signup-k-factor-query.ts"
import { queriesOf } from "../../assessment/queries/support.ts"
import { createClassroom, createStudent } from "../../catalog/queries/support.ts"
import { databaseAt, test } from "./reads-support.ts"

databaseAt("2026-11-16T12:00:00Z")

const from = new Date("2026-11-01T00:00:00Z")
const to = new Date("2026-12-01T00:00:00Z")
const AT = new Date("2026-11-10T09:00:00Z")
const result = () => new SignupKFactorQuery().call({ from, to })

type Seed = { qr?: number; student_invite?: number; teacher_link?: number; code?: number; cold?: number }
async function seed(classroom: { id: number }, counts: Seed, created_at = AT): Promise<void> {
  for (const [source, count] of Object.entries(counts))
    for (let index = 0; index < count; index++)
      await create("signup_attributions", { student_id: (await createStudent()).id, classroom_id: classroom.id, source, created_at })
}

test("l'exemple du PRD : 10 inscrits, 4 QR, 2 invitations, 3 liens, 1 direct donnent k = 0,6", async () => {
  const school = await create("schools", { name: "Lycée Classique" })
  await seed(await createClassroom({ name: "3e B", school_id: school.id }), { qr: 4, student_invite: 2, teacher_link: 3, cold: 1 })

  const { classrooms, total, since } = await result()
  const counts = { signups: 10, qr: 4, studentInvite: 2, teacherLink: 3, code: 0, cold: 1, k: 0.6 }
  expect(classrooms).toEqual([{ name: "3e B", schoolName: "Lycée Classique", ...counts }])
  expect(total).toEqual({ name: null, schoolName: null, ...counts })
  expect(since).toEqual(AT)
})

test("un établissement réunit ses classes", async () => {
  const school = await create("schools", { name: "Lycée Classique" })
  await seed(await createClassroom({ school_id: school.id, name: "6e A" }), { qr: 2, cold: 2 })
  await seed(await createClassroom({ school_id: school.id, name: "6e B" }), { student_invite: 2, code: 1 })

  const counts = { signups: 7, qr: 2, studentInvite: 2, teacherLink: 0, code: 1, cold: 2, k: 4 / 7 }
  expect((await result()).schools).toEqual([{ name: "Lycée Classique", schoolName: null, ...counts }])
})

test("k est null sans inscrit ; les lignes se trient par inscrits, puis par nom", async () => {
  expect(await result()).toMatchObject({ total: { signups: 0, k: null }, since: null })
  for (const [name, cold] of [
    ["B classe", 1],
    ["A classe", 1],
    ["C classe", 2],
  ] as const)
    await seed(await createClassroom({ name }), { cold })

  expect((await result()).classrooms.map(({ name }) => name)).toEqual(["C classe", "A classe", "B classe"])
})

test("la période est [from, to) : la borne basse compte, pas la haute ; since lit toute la base", async () => {
  const classroom = await createClassroom()
  const before = new Date(from.getTime() - 1000)
  for (const at of [from, to, before]) await seed(classroom, { qr: 1 }, at)

  expect(await result()).toMatchObject({ total: { signups: 1 }, since: before })
})

test("un élève anonymisé est exclu", async () => {
  const classroom = await createClassroom()
  await seed(classroom, { qr: 1 })
  const anonymized = await createStudent({ anonymized_at: new Date() })
  await create("signup_attributions", { student_id: anonymized.id, classroom_id: classroom.id, source: "qr", created_at: AT })

  expect((await result()).total.signups).toBe(1)
})

test("20 lignes au plus par tableau, le reste compté", async () => {
  for (let index = 0; index < 22; index++) await seed(await createClassroom(), { cold: 1 })

  const { classrooms, classroomsMore, schools, schoolsMore, total } = await result()
  expect([classrooms.length, classroomsMore, schools.length, schoolsMore, total.signups]).toEqual([20, 2, 20, 2, 22])
})

test("le nombre de requêtes ne dépend pas des données", async () => {
  const empty = (await queriesOf(result)).statements.length
  for (let index = 0; index < 3; index++) await seed(await createClassroom(), { qr: 1, student_invite: 1 })

  expect((await queriesOf(result)).statements).toHaveLength(empty)
})
