import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { TeacherAudienceQuery } from "#server/infrastructure/catalog/queries/teacher-audience-query.ts"
import { createClassroom, createLevel, createMaterial, createSeries, createTeacher, joinSchool, lastSchoolYear } from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

describe("TeacherAudienceQuery", () => {
  const scopeOf = (teacher: { id: number }, school: { id: number }) =>
    new TeacherAudienceQuery().call({ teacherId: teacher.id, schoolId: school.id })
  const byLevel = (pairs: readonly (readonly [number, number | null])[]) => pairs.toSorted(([a], [b]) => a - b)

  test(
    "sa matière, et les (niveau, série) de ses classes actives de l'année ; ni archivée, ni d'une autre année, ni d'un collègue",
    inRollback(async () => {
      const school = await create("schools")
      const maths = await createMaterial("Mathématiques")
      const [tle, seconde, d] = [await createLevel("Tle"), await createLevel("2nde"), await createSeries("D")]
      const classrooms = []
      for (const given of [
        { level_id: tle.id, series_id: d.id },
        { level_id: tle.id, series_id: d.id },
        { level_id: seconde.id },
        { status: "archived" },
        { school_year: lastSchoolYear },
      ]) {
        classrooms.push(await createClassroom({ school_id: school.id, ...given }))
      }
      const teacher = await createTeacher(school, { materials: [maths], classrooms })
      await createTeacher(school, { classrooms: [await createClassroom({ school_id: school.id })] })

      const scope = await scopeOf(teacher, school)
      expect(scope.materialIds).toEqual([maths.id])
      expect(scope.isSeveralMaterials).toBe(false)
      expect(byLevel(scope.audience.pairs)).toEqual(
        byLevel([
          [seconde.id, null],
          [tle.id, d.id],
        ]),
      )
    }),
  )

  test(
    "les niveaux et les matières d'un autre de ses établissements ne comptent pas ; ses matières, dans l'ordre",
    inRollback(async () => {
      const [school, other] = [await create("schools"), await create("schools")]
      const [pc, svt] = [await createMaterial("Physique-Chimie"), await createMaterial("SVT")]
      const [sixth, fifth] = [await createLevel("6ème"), await createLevel("5ème")]
      const teacher = await createTeacher(school, {
        materials: [pc, svt],
        classrooms: [
          await createClassroom({ school_id: school.id, level_id: sixth.id }),
          await createClassroom({ school_id: other.id, level_id: fifth.id }),
        ],
      })
      await joinSchool(teacher, other, [svt])

      const [here, there] = [await scopeOf(teacher, school), await scopeOf(teacher, other)]
      expect([here.audience.pairs, there.audience.pairs]).toEqual([[[sixth.id, null]], [[fifth.id, null]]])
      expect(here.materialIds).toEqual([pc.id, svt.id])
      expect(here.isSeveralMaterials).toBe(true)
      expect(there.materials.map(({ name }) => name)).toEqual(["SVT"])
    }),
  )

  test(
    "sans classe de l'année : une audience vide, sa matière quand même",
    inRollback(async () => {
      const school = await create("schools")
      const svt = await createMaterial("SVT")
      const scope = await scopeOf(await createTeacher(school, { materials: [svt] }), school)
      expect(scope.audience.isEmpty).toBe(true)
      expect(scope.materialIds).toEqual([svt.id])
    }),
  )
})
