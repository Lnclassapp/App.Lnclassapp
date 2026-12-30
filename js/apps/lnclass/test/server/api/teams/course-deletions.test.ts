import { inRollback } from "@lnclass/db/testing"
import { DeleteCourse } from "@lnclass/domain/catalog/use-cases/delete-course"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, expect, it, vi } from "vitest"
import courses from "#server/api/teams/courses.routes.ts"
import { createCourse, createEssential, createSession, createStudent, exerciseOf } from "../../../catalog/queries/support.ts"
import { isThere, readBy } from "../../../catalog/repositories/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, modelOf, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(courses)
afterEach(() => void vi.restoreAllMocks())

const PATH = "/api/teams/courses"

async function suites() {
  const course = await createCourse({ name: "Les suites" })
  const essential = await createEssential(course)
  return { course, essential, exercise: await exerciseOf(essential), path: `${PATH}/${course.slug}` as const }
}

it(
  "la confirmation et la suppression sont réservées à l'équipe ; rien n'est supprimé",
  inRollback(async () => {
    const { course, path } = await suites()
    await expectRights(`GET ${path}/deletion`, teamOnly(200))
    await expectRights(`DELETE ${path}`, teamOnly(200))
    expect(await isThere("courses", course.id)).toBe(true)
  }),
)

it(
  "sans activité : la confirmation, la suppression, le retour au catalogue et la trace au journal",
  inRollback(async () => {
    const { course, exercise, path } = await suites()
    const team = await signInAs("team")
    expect(await modelOf(team, `${path}/deletion`)).toEqual({ slug: course.slug, name: "Les suites", refused: false })

    expect(await team.delete(path)).toMatchObject({
      status: 200,
      json: {
        redirect: "/courses",
        flash: { kind: "notice", message: "Fiche de cours « Les suites » supprimée. Vous pouvez la réimporter depuis Imports." },
      },
    })
    expect([await isThere("courses", course.id), await isThere("exercises", exercise.id)]).toEqual([false, false])
    expect(await audits()).toMatchObject([{ action: "content.deleted", actor_id: team.user.id, subject_id: course.id }])
  }),
)

it(
  "une lecture d'élève suffit : la confirmation s'ouvre sur le refus",
  inRollback(async () => {
    const { essential, path } = await suites()
    await readBy(await createStudent(), essential)
    expect(await modelOf(await signInAs("team"), `${path}/deletion`)).toMatchObject({ refused: true })
  }),
)

it(
  "envoyée malgré tout : 422, la fenêtre passe au refus et rien n'est supprimé",
  inRollback(async () => {
    const { course, exercise, path } = await suites()
    await createSession(await createStudent(), exercise)
    const message = "La fiche de cours « Les suites » a servi à des élèves : elle n'est pas supprimée."
    expect(await (await signInAs("team")).delete(path)).toMatchObject({
      status: 422,
      json: { flash: { kind: "alert", message }, refused: true },
    })
    expect(await isThere("courses", course.id)).toBe(true)
    expect(await audits()).toEqual([])
  }),
)

it(
  "refusée, puis supprimée par un autre avant la relecture : introuvable, pas une panne",
  inRollback(async () => {
    vi.spyOn(DeleteCourse.prototype, "call").mockResolvedValue(failure("conflict", { base: ["student_activity"] }))
    expect((await (await signInAs("team")).delete(`${PATH}/supprimee`)).status).toBe(404)
  }),
)

it(
  "une leçon inconnue est introuvable, pour la confirmation comme pour la suppression",
  inRollback(async () => {
    const team = await signInAs("team")
    expect([(await team.get(`${PATH}/inconnue/deletion`)).status, (await team.delete(`${PATH}/inconnue`)).status]).toEqual([404, 404])
  }),
)
