import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { TeacherSchoolsModel } from "#contracts/school/teacher-schools.ts"
import currentSchools from "#server/api/school/current-schools.routes.ts"
import teacherSchools from "#server/api/school/teacher-schools.routes.ts"
import { type Client, clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { addSchool, currentSchools as currentSchoolsOf } from "../identity/teacher-support.ts"

withDatabase()
beforeAll(() => void testApp([currentSchools, teacherSchools]))

const ADDRESS = "/api/teachers/current-school"
const REFUSED = { redirect: "/teachers", flash: { kind: "alert", message: "Cet établissement ne fait pas partie des vôtres." } }

async function setup() {
  const a = await create("schools", { name: "Lycée moderne d'Abobo" })
  const b = await create("schools", { name: "Collège Saint-Michel" })
  const teacher = await signInAs("teacher", {}, { schoolId: a.id })
  await addSchool(teacher.user, b)
  return { a, b, teacher }
}
const switchTo = (client: Client, school: { public_id: string }) => client.patch(ADDRESS, { school_public_id: school.public_id })
/** L'établissement « En cours », tel que l'écran le montre. */
const current = async (client: Client) =>
  (await client.get<TeacherSchoolsModel>("/api/teachers/schools")).json.schools.find((school) => school.current)?.name

it(
  "ME-08, ME-11 : la session passe sur B, l'accueil le dit ; une autre session garde A",
  inRollback(async () => {
    const { a, b, teacher } = await setup()
    const phone = await clientFor(teacher.user)
    expect((await switchTo(teacher, b)).json).toEqual({
      redirect: "/teachers",
      flash: { kind: "notice", message: "Vous êtes dans Collège Saint-Michel." },
    })
    expect(await currentSchoolsOf(teacher.user)).toEqual([b.id, null])
    expect([await current(teacher), await current(phone)]).toEqual([b.name, a.name])
  }),
)

it(
  "un établissement étranger, inconnu ou absent : le même refus, rien ne change",
  inRollback(async () => {
    const { teacher } = await setup()
    const stranger = await create("schools")
    for (const body of [{ school_public_id: stranger.public_id }, { school_public_id: "inconnu" }, { school_public_id: " " }, {}])
      expect((await teacher.patch(ADDRESS, body)).json).toEqual(REFUSED)
    expect(await currentSchoolsOf(teacher.user)).toEqual([null])
  }),
)

it(
  "ME-10 : l'établissement courant quitté, la session retombe sur le principal, sans erreur",
  inRollback(async () => {
    const { a, b, teacher } = await setup()
    await switchTo(teacher, b)
    await db().deleteFrom("teacher_schools").where("teacher_id", "=", teacher.user.id).where("school_id", "=", b.id).execute()
    expect(await current(teacher)).toBe(a.name)
  }),
)

it("un élève, une direction et l'équipe ne changent pas d'établissement", () =>
  expectRights(`PATCH ${ADDRESS}`, { visitor: 401, student: 403, teacher: 200, school_admin: 403, team: 403 }))
