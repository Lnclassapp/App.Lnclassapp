import { create } from "@lnclass/db/testing"
import { expect } from "vitest"
import { PosterQuery } from "#server/infrastructure/classroom/queries/poster-query.ts"
import { createLevel } from "../../catalog/queries/support.ts"
import { databaseAt, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

test("l'affiche d'une classe ; le kit de l'établissement : ses classes ouvertes de l'année, par niveau puis nom naturel", async () => {
  const school = await create("schools", { name: "Lycée Classique" })
  const [tle, sixth] = [await createLevel("Tle", 7), await createLevel("6ème", 1)]
  const classroom = (level_id: number, name: string, given: object = {}) =>
    create("classrooms", { school_id: school.id, level_id, name, ...given })
  const last = await classroom(tle.id, "Tle D 1")
  for (const name of ["6e 10", "6e 2"]) await classroom(sixth.id, name)
  await classroom(sixth.id, "6e 3", { status: "archived" })
  await classroom(sixth.id, "6e 4", { school_year: "2025-2026" })
  await classroom(sixth.id, "6e 5", { school_id: (await create("schools")).id })
  const query = new PosterQuery()
  const names = async (today?: string) =>
    (await query.forSchool({ schoolId: school.id, ...(today ? { today } : {}) })).map(({ classroomName }) => classroomName)

  const poster = { classroomName: "Tle D 1", schoolName: "Lycée Classique", linkToken: last.link_token }
  expect(await query.forClassroom({ publicId: last.public_id })).toEqual(poster)
  expect(await query.forClassroom({ publicId: "inconnue" })).toBeNull()
  expect(await names()).toEqual(["6e 2", "6e 10", "Tle D 1"])
  expect(await names("2026-08-31")).toEqual(["6e 4"])
  expect((await query.forSchool({ schoolId: school.id })).at(-1)).toEqual(poster)
})
