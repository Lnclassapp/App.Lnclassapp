import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { TeacherSchoolsModel } from "#contracts/school/teacher-schools.ts"
import teacherSchools from "#server/api/school/teacher-schools.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf, refused } from "../identity/support.ts"
import { addSchool, attachments, currentSchools, detach, joinedVia } from "../identity/teacher-support.ts"

withDatabase()
beforeAll(() => void testApp(teacherSchools))

const ADDRESS = "/api/teachers/schools"
const NEUTRAL = "Cet établissement ne peut pas être rejoint."
const NO_SEARCH = { chosen: null, result: null, term: null }
const LAST = { redirect: "/teachers/schools", flash: { kind: "alert", message: "Vous ne pouvez pas quitter votre seul établissement." } }

async function setup() {
  const drena = await create("drenas", { name: "DRENA Abidjan 1" })
  const school = (name: string, sigle: string | null = null) => create("schools", { drena_id: drena.id, name, sigle })
  const [a, b, c] = [await school("Lycée moderne d'Abobo"), await school("Collège Saint-Michel", "CSM"), await school("Collège Notre-Dame")]
  const teacher = await signInAs("teacher", {}, { schoolId: a.id })
  const line = ({ public_id: publicId, name, sigle }: typeof a, current = false) => ({ publicId, name, sigle, current })
  return {
    ...{ a, b, c, teacher, school, line },
    list: async (search = "") => (await teacher.get<TeacherSchoolsModel>(`${ADDRESS}${search}`)).json,
    join: (to: typeof a) => teacher.post<TeacherSchoolsModel>(ADDRESS, { school_public_id: to.public_id }),
    leave: (from: typeof a) => teacher.delete(`${ADDRESS}/${from.public_id}`),
    attached: () => attachments(teacher.user.id),
  }
}

it(
  "ses établissements, le courant marqué, sans DRENA ; au plafond, plus rien à chercher",
  inRollback(async () => {
    const { a, b, c, teacher, line, list } = await setup()
    const page = { stage: "schools", rateLimited: false, errors: {} }
    expect(await list()).toEqual({ ...page, schools: [line(a, true)], search: NO_SEARCH })
    await addSchool(teacher.user, b)
    expect(await list()).toEqual({ ...page, schools: [line(a, true), line(b)], search: NO_SEARCH })
    await addSchool(teacher.user, c)
    expect(await list()).toEqual({ ...page, schools: [line(a, true), line(b), line(c)], search: null })
  }),
)

it(
  "ME-02, ME-06 : rejoindre B : rattachement secondaire, la session y passe, aucune demande, la voie d'arrivée gardée",
  inRollback(async () => {
    const { a, b, teacher, join, attached } = await setup()
    await db().updateTable("teacher_profiles").set({ joined_via: "direction" }).where("user_id", "=", teacher.user.id).execute()
    expect((await join(b)).json).toEqual({
      redirect: "/teachers/classrooms",
      flash: { kind: "notice", message: "Vous avez rejoint Collège Saint-Michel. Sélectionnez vos classes." },
    })
    expect(await attached()).toEqual([
      [a.id, true],
      [b.id, false],
    ])
    expect([await currentSchools(teacher.user), await joinedVia(teacher.user)]).toEqual([[b.id], "direction"])
    expect(await auditsOf("school.changed")).toMatchObject([{ metadata: { change: "teacher_joined", via: "standard" } }])
    expect(await db().selectFrom("school_join_requests").select("id").execute()).toEqual([])
  }),
)

it(
  "ME-04 : à trois établissements, un ajout forgé est refusé dans la page",
  inRollback(async () => {
    const { b, c, teacher, school, join, attached } = await setup()
    await addSchool(teacher.user, b)
    await addSchool(teacher.user, c)
    const refusal = await join(await school("Un quatrième"))
    refused(refusal, { base: ["Vous avez atteint 3 établissements."] })
    expect([refusal.json.schools.length, refusal.json.search, (await attached()).length]).toEqual([3, null, 3])
  }),
)

it(
  "déjà dedans : la raison ; l'établissement qui l'a retiré : l'erreur neutre, le choix gardé ; sans choix : le motif",
  inRollback(async () => {
    const { a, c, teacher, join, attached } = await setup()
    await detach(teacher.user, c)
    refused(await join(a), { base: ["Vous êtes déjà dans cet établissement."] })
    const neutral = await join(c)
    refused(neutral, { school_public_id: [NEUTRAL] })
    expect(neutral.json.search?.chosen).toEqual({ publicId: c.public_id, name: c.name, drenaName: "DRENA Abidjan 1" })
    refused(await teacher.post(ADDRESS), { school_public_id: ["Choisissez votre établissement."], drena_public_id: [NEUTRAL] })
    expect(await attached()).toEqual([[a.id, true]])
  }),
)

it(
  "CA-H4 : quitter archive ses classes et ses devoirs en cours de cet établissement, et eux seuls",
  inRollback(async () => {
    const { a, c, teacher, leave } = await setup()
    await addSchool(teacher.user, c)
    const assigned = async (school: { id: number }) => {
      const classroom = await create("classrooms", { school_id: school.id })
      const keys = { teacher_id: teacher.user.id, classroom_id: classroom.id }
      await create("teacher_classrooms", keys)
      return create("classroom_assignments", { classroom_id: classroom.id, assigned_by_id: teacher.user.id, status: "active" })
    }
    const [gone, kept] = [await assigned(c), await assigned(a)]
    await leave(c)
    const statusOf = async ({ id }: { id: number }) =>
      (await db().selectFrom("classroom_assignments").select("status").where("id", "=", id).executeTakeFirstOrThrow()).status
    expect([await statusOf(gone), await statusOf(kept)]).toEqual(["archived", "active"])
    const teachings = await db().selectFrom("teacher_classrooms").select("classroom_id").where("teacher_id", "=", teacher.user.id).execute()
    expect(teachings).toEqual([{ classroom_id: kept.classroom_id }])
  }),
)

it(
  "ME-13 : quitter B ramène à la page avec son message ; déjà quitté, 404 ; aucun départ noté, il peut revenir",
  inRollback(async () => {
    const { a, b, teacher, join, leave, attached } = await setup()
    await addSchool(teacher.user, b)
    const flash = { kind: "notice", message: "Vous avez quitté Collège Saint-Michel." }
    expect((await leave(b)).json).toEqual({ redirect: "/teachers/schools", flash })
    expect(await attached()).toEqual([[a.id, true]])
    expect((await join(b)).json).toMatchObject({ redirect: "/teachers/classrooms" })
    await leave(b)
    await addSchool(teacher.user, await create("schools"))
    expect((await leave(b)).status).toBe(404)
  }),
)

it(
  "ME-15 : le dernier établissement ne se quitte pas ; celui d'un autre n'existe pas",
  inRollback(async () => {
    const { a, c, leave, attached } = await setup()
    expect((await leave(a)).json).toEqual(LAST)
    expect((await leave(c)).status).toBe(404)
    expect(await attached()).toEqual([[a.id, true]])
  }),
)

it(
  "sans JavaScript, la recherche revient en GET, avec les DRENA",
  inRollback(async () => {
    const { c, list } = await setup()
    const rows = [{ publicId: c.public_id, name: c.name, drenaName: "DRENA Abidjan 1" }]
    expect((await list("?school_q=notre%20dame")).search).toEqual({ chosen: null, result: { rows, more: false }, term: "notre dame" })
  }),
)

it(
  "au-delà de 10 ajouts par minute : 429, la page sans recherche, rien n'est rejoint",
  inRollback(async () => {
    const { a, b, join, attached, line } = await setup()
    for (let index = 0; index < 10; index++) expect((await join(a)).status).toBe(422)
    const { status, json } = await join(b)
    expect([status, json]).toEqual([429, { stage: "schools", schools: [line(a, true)], search: null, rateLimited: true, errors: {} }])
    expect(await attached()).toEqual([[a.id, true]])
  }),
)

it("les autres rôles n'ont pas d'établissements : ni lire, ni rejoindre, ni quitter", async () => {
  const refusals = { visitor: 401, student: 403, school_admin: 403, team: 403 }
  for (const route of [`GET ${ADDRESS}`, `POST ${ADDRESS}`, `DELETE ${ADDRESS}/sch-1`] as const) await expectRights(route, refusals)
})
