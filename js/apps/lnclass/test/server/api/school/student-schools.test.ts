import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import studentSchools from "#server/api/school/student-schools.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
beforeAll(() => void testApp(studentSchools))

async function studentAtSchool() {
  const drena = await create("drenas", { name: "Agboville" })
  const school = await create("schools", {
    name: "Collège Moderne 1 de Tiassalé",
    sigle: "CM1T",
    school_type: "public",
    drena_id: drena.id,
  })
  const classroom = await create("classrooms", { school_id: school.id })
  const student = await signInAs("student")
  await create("classroom_students", { classroom_id: classroom.id, student_id: student.user.id, primary: true })
  const read = async (query = "") => (await student.get(`/api/students/school${query}`)).json
  return { school, classroom, student, read }
}
const model = { name: "Collège Moderne 1 de Tiassalé", sigle: "CM1T", drenaName: "Agboville", schoolType: "public" }

it(
  "réservé à l'élève ; sans classe, il revient à son accueil",
  inRollback(async () => {
    await expectRights("GET /api/students/school", { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })
    expect((await (await signInAs("student")).get("/api/students/school")).json).toEqual({ redirect: "/students" })
  }),
)

it(
  "l'élève lit l'établissement de sa classe, quels que soient les paramètres",
  inRollback(async () => {
    const { school, read } = await studentAtSchool()
    const other = await create("schools", { name: "Lycée Classique d'Abidjan" })
    expect(await read(`?school_id=${other.id}&id=${other.public_id}&school_public_id=${other.public_id}&student_id=0`)).toEqual(model)
    await db().updateTable("schools").set({ sigle: null, school_type: "private" }).where("id", "=", school.id).execute()
    expect(await read()).toEqual({ ...model, sigle: null, schoolType: "private" })
  }),
)

it.each(["quittée", "archivée"])("une classe %s ramène l'élève à son accueil", (change) =>
  inRollback(async () => {
    const { classroom, student, read } = await studentAtSchool()
    if (change === "quittée")
      await db()
        .updateTable("classroom_students")
        .set({ left_at: new Date(Date.now() - 86_400_000) })
        .where("student_id", "=", student.user.id)
        .execute()
    else await db().updateTable("classrooms").set({ status: "archived", archived_at: new Date() }).where("id", "=", classroom.id).execute()
    expect(await read()).toEqual({ redirect: "/students" })
  })(),
)
