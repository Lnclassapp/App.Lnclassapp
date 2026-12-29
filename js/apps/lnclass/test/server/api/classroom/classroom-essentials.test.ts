import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import classroomEssentials from "#server/api/classroom/classroom-essentials.routes.ts"
import { createCourse, createEssential, joinClassroom, schoolYear } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(classroomEssentials)

type Slug = { slug: string }
const pathOf = (classroom: { public_id: string }, course: Slug, essential: Slug) =>
  `/classrooms/${classroom.public_id}/courses/${course.slug}/essentials/${essential.slug}` as const

async function lesson() {
  const teacher = await signInAs("teacher")
  const course = await createCourse({ name: "Génétique et évolution" })
  const classroom = async (status = "active") => {
    const row = await create("classrooms", { school_id: teacher.schoolId ?? 0, level_id: course.level_id, school_year: schoolYear, status })
    await create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: row.id })
    return row
  }
  return { teacher, course, classroom, essential: await createEssential(course, { name: "La méiose" }) }
}

it(
  "l'enseignant de la classe et l'équipe vont à la leçon dans cette classe, sur la notion",
  inRollback(async () => {
    const { teacher, course, classroom, essential } = await lesson()
    const room = await classroom()
    const redirect = `/classrooms/${room.public_id}/courses/${course.slug}#notion-${essential.slug}`
    for (const client of [teacher, await signInAs("team")])
      expect(await client.get(`/api${pathOf(room, course, essential)}`)).toMatchObject({ status: 200, json: { redirect } })
  }),
)

it(
  "refusée au visiteur, à l'élève même de la classe, à la direction et à un enseignant du même établissement sans cette classe",
  inRollback(async () => {
    const { teacher, course, classroom, essential } = await lesson()
    const room = await classroom()
    const path = `/api${pathOf(room, course, essential)}` as const
    await expectRights(
      `GET ${path}`,
      { visitor: 401, student: 403, teacher: 403, school_admin: 403 },
      { options: { schoolId: teacher.schoolId } },
    )
    const student = await signInAs("student")
    await joinClassroom(room, student.user)
    const reply = await student.get(path)
    expect([reply.status, reply.json]).toEqual([403, { error: "forbidden" }])
    expect((await visitor().get(path)).text).not.toContain("notion-")
  }),
)

it(
  "404, jamais de renvoi : classe archivée ou inconnue ; notion inconnue, en brouillon ou d'une autre leçon ; leçon en brouillon",
  inRollback(async () => {
    const { teacher, course, classroom, essential } = await lesson()
    const [room, archived] = [await classroom(), await classroom("archived")]
    const draftCourse = await createCourse({ status: "draft" })
    const cases = [
      [archived, course, essential],
      [{ public_id: "inconnue" }, course, essential],
      [room, course, { slug: "inconnue" }],
      [room, course, await createEssential(course, { status: "draft" })],
      [room, await createCourse(), essential],
      [room, draftCourse, await createEssential(draftCourse)],
    ] as const
    for (const [index, [inRoom, on, notion]] of cases.entries()) {
      const { status, json } = await teacher.get(`/api${pathOf(inRoom, on, notion)}`)
      expect([status, json], `cas ${index}`).toEqual([404, { error: "not_found" }])
    }
  }),
)
