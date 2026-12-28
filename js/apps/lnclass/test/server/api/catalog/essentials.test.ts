import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import essentials from "#server/api/catalog/essentials.routes.ts"
import { createCourse, createEssential, createLevel } from "../../../catalog/queries/support.ts"
import { signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { signInStudentFor } from "./revision-support.ts"

withDatabase()
testApp(essentials)

type Slug = { slug: string }
const oldPath = (course: Slug, essential: Slug) => `/api/courses/${course.slug}/essentials/${essential.slug}`
async function lesson() {
  const course = await createCourse({ name: "Génétique et évolution" })
  return { course, essential: await createEssential(course, { name: "La méiose" }) }
}

it(
  "l'élève va à sa fiche de révision, un enseignant et l'équipe à la leçon, sur la notion ; l'équipe même pour un brouillon",
  inRollback(async () => {
    const { course, essential } = await lesson()
    const draft = await createEssential(course, { name: "Brouillon", status: "draft" })
    const teacher = await signInAs("teacher")
    const own = { teacher_id: teacher.user.id, school_id: teacher.schoolId ?? 0 }
    await create("teacher_school_materials", { ...own, material_id: course.material_id })
    const page = `/courses/${course.slug}`

    const cases = [
      [await signInStudentFor(course), essential, `${page}/fiche#notion-${essential.slug}`],
      [teacher, essential, `${page}#notion-${essential.slug}`],
      [await signInAs("team"), draft, `${page}#notion-${draft.slug}`],
    ] as const
    for (const [client, notion, redirect] of cases)
      expect(await client.get(oldPath(course, notion))).toMatchObject({ status: 200, json: { redirect } })
  }),
)

it(
  "un visiteur va à la connexion, sans apprendre l'adresse de la leçon",
  inRollback(async () => {
    const { course, essential } = await lesson()
    const { status, text } = await visitor().get(oldPath(course, essential))
    expect(status).toBe(401)
    expect(text).not.toContain("notion-")
  }),
)

it(
  "404, jamais de renvoi : brouillon, notion inconnue, autre leçon, leçon inconnue, en brouillon ou d'un autre niveau, autre matière",
  inRollback(async () => {
    const { course, essential } = await lesson()
    const siblings = { level: { id: course.level_id }, material: { id: course.material_id } }
    const draft = await createEssential(course, { status: "draft" })
    const other = await createCourse(siblings)
    const draftCourse = await createCourse({ ...siblings, status: "draft" })
    const elsewhere = await createCourse({ ...siblings, level: await createLevel() })
    const student = await signInStudentFor(course)
    const cases = [
      [course, draft],
      [course, { slug: "inconnue" }],
      [other, essential],
      [{ slug: "lecon-inconnue" }, essential],
      [draftCourse, await createEssential(draftCourse)],
      [elsewhere, await createEssential(elsewhere)],
    ] as const
    for (const [index, [lessonOf, notion]] of cases.entries()) {
      const { status, json } = await student.get(oldPath(lessonOf, notion))
      expect([status, json], `cas ${index}`).toEqual([404, { error: "not_found" }])
    }
    expect((await (await signInAs("teacher")).get(oldPath(course, essential))).status).toBe(404)
  }),
)
