import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { type MaterialTag, TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"
import { addTeacherSchool, countQueries, defined, HOUR, material, person, school, teacher, withDatabase } from "./support.ts"

withDatabase()
const query = new TeacherMaterialsQuery()
const shortnames = (tags: readonly MaterialTag[] | undefined) => tags?.map(({ shortname }) => shortname)

async function seed() {
  const [pc, svt] = [await material("Physique-Chimie", "PC"), await material("SVT", "SVT")]
  const [lycee, other] = [await school(), await school()]
  const both = await teacher({ school: lycee, materials: [pc, svt] })
  await addTeacherSchool(both, other, { materials: [svt, pc], at: new Date(Date.UTC(2026, 9, 5) + 24 * HOUR) })
  return { pc, svt, lycee, other, both }
}

describe("TeacherMaterialsQuery", () => {
  it(
    "les matières de chaque enseignant dans cet établissement, dans l'ordre, en une requête",
    inRollback(async () => {
      const { pc, svt, lycee, both } = await seed()
      const one = await teacher({ school: lycee, materials: [svt] })
      const none = await person("teacher")
      let tags = new Map<number, MaterialTag[]>()

      const queries = await countQueries(async () => {
        tags = await query.tagsFor({ teacherIds: [both.id, one.id, none.id], schoolId: lycee.id })
      })

      expect(queries).toBe(1)
      expect(tags.get(both.id)).toEqual([
        { id: pc.id, name: "Physique-Chimie", shortname: "PC", category: pc.category, slug: pc.slug },
        { id: svt.id, name: "SVT", shortname: "SVT", category: svt.category, slug: svt.slug },
      ])
      expect([shortnames(tags.get(one.id)), shortnames(tags.get(none.id))]).toEqual([["SVT"], []])
      expect((await query.tagsFor({ teacherIds: [], schoolId: lycee.id })).size).toBe(0)
    }),
  )

  it(
    "sans établissement, toutes ses listes, chaque matière une fois ; une paire répétée ne revient pas",
    inRollback(async () => {
      const { other, both } = await seed()
      const all = { teacherId: both.id, schoolId: null }

      const lists = await query.forPairs([all, { teacherId: both.id, schoolId: other.id }, all])

      expect(lists.map(({ schoolId, tags }) => [schoolId, shortnames(tags)])).toEqual([
        [null, ["PC", "SVT"]],
        [other.id, ["SVT", "PC"]],
      ])
    }),
  )

  it(
    "column et fromJson : les mêmes listes dans la requête d'une autre table, sans requête de plus",
    inRollback(async () => {
      const { lycee, other, both } = await seed()
      const none = await person("teacher")
      await addTeacherSchool(none, lycee)
      await create("teacher_school_departures", { teacher_id: both.id, school_id: other.id })
      await create("school_join_requests", { teacher_id: both.id, school_id: lycee.id })
      await create("messages", { author_id: both.id, school_id: other.id })

      const schools = await db()
        .selectFrom("teacher_schools")
        .select(TeacherMaterialsQuery.column("teacher_schools").as("tags"))
        .orderBy("id")
        .execute()
      const departure = await db()
        .selectFrom("teacher_school_departures")
        .select(TeacherMaterialsQuery.column("teacher_school_departures").as("tags"))
        .executeTakeFirstOrThrow()
      const request = await db()
        .selectFrom("school_join_requests")
        .select(TeacherMaterialsQuery.column("school_join_requests").as("tags"))
        .executeTakeFirstOrThrow()
      const message = await db()
        .selectFrom("messages")
        .select(TeacherMaterialsQuery.column("messages").as("tags"))
        .executeTakeFirstOrThrow()

      const read = [...schools, departure, request, message].map(({ tags }) => shortnames(TeacherMaterialsQuery.fromJson(tags)))
      expect(read).toEqual([["PC", "SVT"], ["SVT", "PC"], [], ["SVT", "PC"], ["PC", "SVT"], ["SVT", "PC"]])
      expect(request.tags).toHaveLength(4)
    }),
  )

  it(
    "le libellé : le nom seul pour une matière, les noms courts pour plusieurs, null sans matière",
    inRollback(async () => {
      const { lycee, both } = await seed()
      const tags = defined((await query.tagsFor({ teacherIds: [both.id], schoolId: lycee.id })).get(both.id))
      expect([tags, tags.slice(0, 1), []].map((some) => TeacherMaterialsQuery.label(some))).toEqual(["PC, SVT", "Physique-Chimie", null])
    }),
  )
})
