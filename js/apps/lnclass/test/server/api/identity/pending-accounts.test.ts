import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import pendingAccounts from "#server/api/identity/pending-accounts.routes.ts"
import teacherSchools from "#server/api/school/teacher-schools.routes.ts"
import { type Client, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { detach } from "./teacher-support.ts"

withDatabase()
beforeAll(() => void testApp([pendingAccounts, teacherSchools]))

const page = (client: Client, search = "") => client.get<PendingAccountModel>(`/api/account/pending${search}`)
const homeless = () => signInAs("teacher", {}, { schoolId: null })
const NO_SEARCH = { chosen: null, result: null, term: null }
const JOIN = { stage: "school_join", rejectedBy: null, search: NO_SEARCH, errors: {} }
const waiting = (who: string) => ({ stage: "waiting", who, errors: {} })

it(
  "IL-02 : un élève sans classe, sans boucle ; avec un historique, il le retrouve ; tout autre rôle attend",
  inRollback(async () => {
    const student = await signInAs("student")
    for (let index = 0; index < 2; index++) expect((await page(student)).json).toEqual(waiting("student"))
    await create("classroom_students", { classroom_id: (await create("classrooms")).id, student_id: student.user.id, primary: false })
    expect((await page(student)).json).toEqual(waiting("former_student"))
    expect((await page(await signInAs("school_admin"))).json).toEqual(waiting("other"))
  }),
)

it("les droits : tout compte connecté, un enseignant sans établissement compris", async () => {
  const everyone = { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 }
  await expectRights("GET /api/account/pending", everyone, { options: { schoolId: null } })
})

it(
  "IE-18 : un enseignant retiré est retenu sur l'écran d'attente et cherche son établissement",
  inRollback(async () => {
    const school = await create("schools")
    const teacher = await signInAs("teacher", {}, { schoolId: school.id })
    await db().deleteFrom("teacher_schools").where("teacher_id", "=", teacher.user.id).execute()
    await detach(teacher.user, school)
    expect((await teacher.get("/api/teachers/schools")).json).toEqual({ redirect: "/account/pending" })
    expect((await page(teacher)).json).toEqual(JOIN)
  }),
)

it(
  "IE-18 : sans JavaScript, la recherche revient en GET : les actifs, avec leur DRENA ; un tableau et un code sont ignorés",
  inRollback(async () => {
    const { id: drena_id } = await create("drenas", { name: "Abidjan 1" })
    const { public_id: publicId, name } = await create("schools", { drena_id, name: "Lycée Classique d'Abidjan" })
    await create("schools", { drena_id, name: "Lycée Classique fermé", status: "inactive" })
    await create("schools", { name: "Lycée de Bouaké" })
    const teacher = await homeless()
    const search = { chosen: null, result: { rows: [{ publicId, name, drenaName: "Abidjan 1" }], more: false }, term: "classique" }
    expect((await page(teacher, "?school_q=classique")).json).toEqual({ ...JOIN, search })
    expect((await page(teacher, "?school_q[]=abidjan&school_code=k7m4qz")).json).toEqual(JOIN)
  }),
)

it(
  "GD-22, CP-11, CP-12 : la demande en attente se lit sans formulaire ; refusée, au-dessus du formulaire ; approuvée, elle se tait",
  inRollback(async () => {
    const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
    const decided = { decided_at: new Date(), decided_via: "team" }
    const read = async (attributes: object) => {
      const teacher = await homeless()
      await create("school_join_requests", { teacher_id: teacher.user.id, school_id: school.id, ...attributes })
      return (await page(teacher)).json
    }
    expect(await read({ status: "pending" })).toEqual({ stage: "join_request", status: "pending", schoolName: school.name, errors: {} })
    expect(await read({ status: "rejected", ...decided })).toEqual({ ...JOIN, rejectedBy: school.name })
    expect(await read({ status: "approved", ...decided })).toEqual(JOIN)
  }),
)

it(
  "un enseignant rattaché qui ouvre l'écran lit le texte général, sans formulaire",
  inRollback(async () => expect((await page(await signInAs("teacher"))).json).toEqual(waiting("teacher"))),
)
