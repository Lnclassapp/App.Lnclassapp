import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { TeachingSelectionQuery } from "#server/infrastructure/classroom/queries/teaching-selection-query.ts"
import { update } from "../../assessment/queries/support.ts"
import { createLevel } from "../../catalog/queries/support.ts"
import { databaseAt, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

async function setup() {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
  const sixth = await createLevel("6ème", 1, "first")
  const third = await createLevel("3ème", 4, "first")
  const classroom = (level: { id: number }, name: string, given: object = {}) =>
    create("classrooms", { school_id: school.id, level_id: level.id, name, ...given })
  const call = (teacher: { id: number }, given: { schoolId?: number; today?: string } = {}) =>
    new TeachingSelectionQuery().call({ teacherId: teacher.id, schoolId: school.id, ...given })
  const names = async (teacher: { id: number }, given: { today?: string } = {}) =>
    (await call(teacher, given)).levels.map((level) => [level.name, level.classrooms.map(({ name }) => name)])
  return { school, sixth, third, classroom, call, names }
}

test("les classes actives de l'école et de l'année, par position de niveau, puis par nom dans l'ordre naturel", async () => {
  const { school, sixth, third, classroom, call, names } = await setup()
  const thirdB = await classroom(third, "3ème B")
  for (const name of ["6ème 10", "6ème 2", "6ème 1"]) await classroom(sixth, name)
  await classroom(third, "3ème A")
  const teacher = await teacherOf({ school, classrooms: [thirdB] })

  const row = await call(teacher)
  expect(row.schoolName).toBe("Lycée Classique d'Abidjan")
  expect(await names(teacher)).toEqual([
    ["6ème", ["6ème 1", "6ème 2", "6ème 10"]],
    ["3ème", ["3ème A", "3ème B"]],
  ])
  const declared = row.levels.flatMap(({ classrooms }) => classrooms).filter((found) => found.declared)
  expect(declared.map(({ publicId }) => publicId)).toEqual([thirdB.public_id])
  expect(row.declaredCount).toBe(1)
})

test("schoolSigle : le sigle de l'école, null s'il est vide ou absent", async () => {
  const { school, call } = await setup()
  const teacher = await teacherOf({ school })
  for (const [sigle, shown] of [
    ["LCA", "LCA"],
    ["", null],
    [null, null],
  ] as const) {
    await update("schools", school.id, { sigle })
    expect((await call(teacher)).schoolSigle).toBe(shown)
  }
})

test("écarte les classes archivées, celles d'une autre année et celles d'une autre école", async () => {
  const { school, sixth, classroom, call, names } = await setup()
  await classroom(sixth, "6ème 1")
  await classroom(sixth, "6ème 9", { status: "archived" })
  await classroom(sixth, "6ème 8", { school_year: "2020-2021" })
  await classroom(sixth, "6ème 7", { school_id: (await create("schools")).id })
  const teacher = await teacherOf({ school })

  expect(await names(teacher)).toEqual([["6ème", ["6ème 1"]]])
  expect((await call(teacher)).declaredCount).toBe(0)
})

test("l'année suit la date donnée : en août, c'est encore l'année qui finit", async () => {
  const { school, sixth, classroom, names } = await setup()
  await classroom(sixth, "6ème 1", { school_year: "2025-2026" })
  await classroom(sixth, "6ème 2", { school_year: "2026-2027" })

  expect(await names(await teacherOf({ school }), { today: "2026-08-31" })).toEqual([["6ème", ["6ème 1"]]])
})

test("la déclaration d'un autre enseignant ne compte pas ; une école sans classe donne une liste vide", async () => {
  const { school, sixth, classroom, call } = await setup()
  await teacherOf({ school, classrooms: [await classroom(sixth, "6ème 1")] })
  const teacher = await teacherOf({ school })
  expect((await call(teacher)).levels.flatMap(({ classrooms }) => classrooms).map(({ declared }) => declared)).toEqual([false])

  const empty = await create("schools", { name: "Collège Voltaire" })
  const row = await call(teacher, { schoolId: empty.id })
  expect([row.schoolName, row.levels, row.declaredCount]).toEqual(["Collège Voltaire", [], 0])
})

test("l'onboarding vient du profil, pas des classes déclarées", async () => {
  const { school, sixth, classroom, call } = await setup()
  const pending = await teacherOf({ school, onboarded: false, classrooms: [await classroom(sixth, "6ème 1")] })
  expect((await call(pending)).onboarded).toBe(false)
  expect((await call(await teacherOf({ school }))).onboarded).toBe(true)
})
