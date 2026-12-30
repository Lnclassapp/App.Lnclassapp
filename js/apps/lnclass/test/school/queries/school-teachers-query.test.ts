import { create } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { SchoolTeachersQuery } from "#server/infrastructure/school/queries/school-teachers-query.ts"
import {
  attach,
  classroom,
  countQueries,
  database,
  type Id,
  inRollback,
  level,
  material,
  school,
  student,
  teacher,
  YEAR,
} from "./support.ts"

database()

const query = new SchoolTeachersQuery()
const overview = ({ id }: Id) => query.call({ schoolId: id, schoolYear: YEAR })

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const second = await level("2nde", 5)
  const open = (name: string, attributes: Parameters<typeof classroom>[0] = {}) =>
    classroom({ school_id: here.id, level_id: second.id, name, school_year: YEAR, ...attributes })
  return { here, open, final: await level("Tle", 7), maths: await material("Mathématiques") }
}
const request = async (at: Id, from: Id) => create("school_join_requests", { school_id: at.id, teacher_id: from.id, status: "pending" })

describe("SchoolTeachersQuery", () => {
  it(
    "un enseignant avec son public_id, son prénom, sa matière et ses classes, niveau puis nom",
    inRollback(async () => {
      const { here, open, final, maths } = await setup()
      const classrooms = [await open("Tle D 2", { level_id: final.id }), await open("2nde C 1")]
      const awa = await teacher({ school: here, first_name: "Awa", last_name: "Koné", materials: [maths], classrooms })
      const { id, name, shortname, category, slug } = maths
      const materials = [{ id, name, shortname, category, slug }]
      expect(await overview(here)).toEqual({
        schoolName: "Lycée Moderne de Bouaké",
        teachers: [{ publicId: awa.public_id, firstName: "Awa", name: "Awa Koné", materials, classroomNames: ["2nde C 1", "Tle D 2"] }],
      })
    }),
  )

  it(
    "ses deux matières d'ici, dans l'ordre ; pas celles d'un autre de ses établissements",
    inRollback(async () => {
      const { here, maths } = await setup()
      const awa = await teacher({ school: here, materials: [await material("Physique-Chimie"), maths] })
      await attach(awa, await school(), { materials: [await material("Philosophie")] })
      const { teachers } = await overview(here)
      expect(teachers.map((row) => row.materials.map(({ name }) => name))).toEqual([["Physique-Chimie", "Mathématiques"]])
    }),
  )

  it(
    "principal ou non, par nom ; ni anonymisé, ni en attente, ni d'ailleurs",
    inRollback(async () => {
      const { here } = await setup()
      await attach(await teacher({ first_name: "Awa", last_name: "Koné" }), here)
      await teacher({ school: here, first_name: "Yao", last_name: "Brou" })
      await teacher({ school: here, last_name: "Anonyme", anonymized_at: new Date() })
      await request(here, await teacher({ school: null, last_name: "Attente" }))
      await teacher({ last_name: "Ailleurs" })
      expect((await overview(here)).teachers.map((row) => [row.name, row.classroomNames])).toEqual([
        ["Yao Brou", []],
        ["Awa Koné", []],
      ])
    }),
  )

  it(
    "ses classes : actives, de l'année, de cet établissement seulement",
    inRollback(async () => {
      const { here, open } = await setup()
      const other = await school()
      const classrooms = [
        await open("2nde C 1"),
        await open("2nde C 2", { status: "archived" }),
        await open("2nde C 3", { school_year: "2025-2026" }),
        await open("2nde A 1", { school_id: other.id }),
      ]
      await attach(await teacher({ school: here, classrooms }), other)
      expect((await overview(here)).teachers.map((row) => row.classroomNames)).toEqual([["2nde C 1"]])
      expect((await overview(other)).teachers.map((row) => row.classroomNames)).toEqual([["2nde A 1"]])
    }),
  )

  it(
    "un établissement sans enseignant : liste vide",
    inRollback(async () => {
      const { here } = await setup()
      await teacher()
      expect(await overview(here)).toEqual({ schoolName: "Lycée Moderne de Bouaké", teachers: [] })
    }),
  )

  it(
    "trois requêtes, quel que soit le nombre d'enseignants et de classes",
    inRollback(async () => {
      const { here, open } = await setup()
      for (const name of ["A", "B", "C"]) await teacher({ school: here, classrooms: [await open(name)] })
      expect(await countQueries(() => overview(here))).toBeLessThanOrEqual(3)
      expect((await overview(here)).teachers).toHaveLength(3)
    }),
  )

  it(
    "la confirmation du retrait : nom et prénom, en une requête",
    inRollback(async () => {
      const { here } = await setup()
      const { public_id: publicId } = await teacher({ school: here, first_name: "Awa", last_name: "Koné" })
      const read = () => query.teacher({ schoolId: here.id, publicId })
      expect(await countQueries(read)).toBe(1)
      expect(await read()).toEqual({ publicId, firstName: "Awa", name: "Awa Koné" })
    }),
  )

  it(
    "la confirmation du retrait : null pour un enseignant d'ailleurs, en attente, anonymisé, un autre rôle ou un inconnu",
    inRollback(async () => {
      const { here } = await setup()
      const pending = await teacher({ school: null })
      await request(here, pending)
      const pupil = await student()
      await attach(pupil, here, { primary: true })
      const refused = [await teacher(), await teacher({ school: here, anonymized_at: new Date() }), pending, pupil]
      for (const publicId of [...refused.map((user) => user.public_id), "abcdefghijkmno"]) {
        expect(await query.teacher({ schoolId: here.id, publicId }), publicId).toBeNull()
      }
      const { public_id: publicId } = await teacher({ school: here })
      expect(await query.teacher({ schoolId: (await school()).id, publicId })).toBeNull()
    }),
  )
})
