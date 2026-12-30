import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { JoinCodePreviewQuery } from "#server/infrastructure/classroom/queries/join-code-preview-query.ts"
import { JoinPreviewQuery } from "#server/infrastructure/classroom/queries/join-preview-query.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const NOW = new Date("2026-11-16T12:00:00Z")
const link = (token: string | null) => new JoinPreviewQuery().link({ token })
const code = (value: string | null) => new JoinCodePreviewQuery().code({ code: value })
const update = (id: number, values: object) => db().updateTable("classrooms").set(values).where("id", "=", id).execute()
const updateSchool = (id: number, values: object) => db().updateTable("schools").set(values).where("id", "=", id).execute()

async function setup() {
  const school = await create("schools", { name: "Collège Moderne 1 de Tiassalé" })
  const level = await create("levels", { name: "3ème" })
  return { school, classroom: await create("classrooms", { school_id: school.id, level_id: level.id, name: "3e B" }) }
}

/** Le plafond atteint, puis l'élève parti. */
async function fullThenNot(read: () => Promise<{ full: boolean } | null>, classroomId: number) {
  await update(classroomId, { max_students: 1 })
  await create("classroom_students", { classroom_id: classroomId })
  expect((await read())?.full).toBe(true)
  await db().updateTable("classroom_students").set({ left_at: NOW }).where("classroom_id", "=", classroomId).execute()
  expect((await read())?.full).toBe(false)
}

describe("JoinCodePreviewQuery", () => {
  it(
    "CA-B2 : les noms de la classe, du niveau et de l'établissement (son sigle s'il en a un), « pas complète », rien d'autre",
    inRollback(async () => {
      const { school, classroom } = await setup()
      await create("teacher_classrooms", { classroom_id: classroom.id })
      await create("classroom_students", { classroom_id: classroom.id })
      const row = { classroomName: "3e B", levelName: "3ème", schoolLabel: "Collège Moderne 1 de Tiassalé", full: false }

      expect(await code(classroom.join_code)).toEqual(row)
      await updateSchool(school.id, { sigle: "" })
      expect(await code(classroom.join_code)).toEqual(row)
      await updateSchool(school.id, { sigle: "CM1 Tiassalé" })
      expect(await code(classroom.join_code)).toEqual({ ...row, schoolLabel: "CM1 Tiassalé" })
    }),
  )

  it(
    "le code tel que l'enseignant l'écrit : capitales, espaces, tiret",
    inRollback(async () => {
      const { join_code } = (await setup()).classroom
      const [left, right] = [join_code.slice(0, 3), join_code.slice(3)]
      for (const typed of [`${left} ${right}`.toUpperCase(), `${left}-${right}`]) expect((await code(typed))?.classroomName).toBe("3e B")
    }),
  )

  it(
    "complète quand l'effectif actif atteint le plafond",
    inRollback(async () => {
      const { classroom } = await setup()
      await fullThenNot(() => code(classroom.join_code), classroom.id)
    }),
  )

  it(
    "CA-B3 : code inconnu, mal formé, absent, classe archivée, établissement pas actif : toujours null",
    inRollback(async () => {
      const { school, classroom } = await setup()
      for (const value of ["zzzzzz", "abc", "abcdefg", "i0o1l!", null, ""]) expect(await code(value), String(value)).toBeNull()

      await update(classroom.id, { status: "archived", archived_at: NOW })
      expect(await code(classroom.join_code)).toBeNull()
      await update(classroom.id, { status: "active", archived_at: null })
      expect(await code(classroom.join_code)).not.toBeNull()
      for (const status of ["draft", "inactive"]) {
        await updateSchool(school.id, { status })
        expect(await code(classroom.join_code), status).toBeNull()
      }
    }),
  )

  it(
    "l'ancien code d'une classe dont le lien et le code ont changé est inconnu",
    inRollback(async () => {
      const { classroom } = await setup()
      await new ClassroomRepository().regenerateLinkAndCode({ id: classroom.id })
      const { join_code } = await db().selectFrom("classrooms").where("id", "=", classroom.id).select("join_code").executeTakeFirstOrThrow()

      expect(await code(classroom.join_code)).toBeNull()
      expect(await code(join_code)).not.toBeNull()
    }),
  )
})

describe("JoinPreviewQuery", () => {
  const row = { classroomName: "3e B", schoolName: "Collège Moderne 1 de Tiassalé", levelName: "3ème", full: false, archived: false }

  it(
    "IL-08 : le jeton donne les noms de la classe, de l'établissement et du niveau, « pas complète », rien d'autre",
    inRollback(async () => {
      const { classroom } = await setup()
      await create("teacher_classrooms", { classroom_id: classroom.id })
      await create("classroom_students", { classroom_id: classroom.id })
      expect(await link(classroom.link_token)).toEqual(row)
    }),
  )

  it(
    "IL-05 : complète quand l'effectif actif atteint le plafond",
    inRollback(async () => {
      const { classroom } = await setup()
      await fullThenNot(() => link(classroom.link_token), classroom.id)
    }),
  )

  it(
    "IL-09 : jeton inconnu ou remplacé, établissement pas actif : null",
    inRollback(async () => {
      const { school, classroom } = await setup()
      for (const token of ["cccccccccccc", null, "", "kfm37"]) expect(await link(token), String(token)).toBeNull()
      for (const status of ["draft", "inactive"]) {
        await updateSchool(school.id, { status })
        expect(await link(classroom.link_token), status).toBeNull()
      }
      await updateSchool(school.id, { status: "active" })
      await update(classroom.id, { link_token: "ffffffffffff" })
      expect(await link(classroom.link_token)).toBeNull()
      expect((await link("ffffffffffff"))?.classroomName).toBe("3e B")
    }),
  )

  it(
    "ADR-0088 : une classe archivée garde son lien et le dit ; restaurée, comme avant",
    inRollback(async () => {
      const { school, classroom } = await setup()
      await update(classroom.id, { status: "archived", archived_at: NOW })
      expect(await link(classroom.link_token)).toEqual({ ...row, archived: true })

      await updateSchool(school.id, { status: "inactive" })
      expect(await link(classroom.link_token)).toBeNull()

      await updateSchool(school.id, { status: "active" })
      await update(classroom.id, { status: "active", archived_at: null })
      expect(await link(classroom.link_token)).toEqual(row)
    }),
  )
})
