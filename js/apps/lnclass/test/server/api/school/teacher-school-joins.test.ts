import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { TeacherSchoolJoinModel } from "#contracts/school/teacher-school-joins.ts"
import teacherRegistrations from "#server/api/identity/teacher-registrations.routes.ts"
import teacherSchoolJoins from "#server/api/school/teacher-school-joins.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf } from "../identity/support.ts"
import { addSchool, attachments, currentSchools, detach, joinedVia, referralTokenOf, schoolTokenOf } from "../identity/teacher-support.ts"

withDatabase()
beforeAll(() => void testApp([teacherSchoolJoins, teacherRegistrations]))

async function setup() {
  const a = await create("schools", { name: "Lycée moderne d'Abobo" })
  const drena = await create("drenas", { name: "DRENA Abidjan 4" })
  const b = await create("schools", { name: "Collège Saint-Michel", drena_id: drena.id })
  const teacher = await signInAs("teacher", {}, { schoolId: a.id })
  await db().updateTable("teacher_profiles").set({ joined_via: "standard" }).where("user_id", "=", teacher.user.id).execute()
  const open = (token: string) => teacher.get<TeacherSchoolJoinModel>(`/api/teachers/schools/join/${token}`)
  const join = (token: string) => teacher.post<TeacherSchoolJoinModel>(`/api/teachers/schools/join/${token}`)
  const attached = () => attachments(teacher.user.id)
  const confirm = (token: string, inviter: object) => ({
    ...{ stage: "confirm", token, errors: {}, schoolName: b.name, drenaName: "DRENA Abidjan 4" },
    ...inviter,
  })
  return { a, b, teacher, open, join, attached, confirm, token: b.direction_invite_token }
}

it(
  "ME-01 : le lien de la direction, ouvert connecté, propose de rejoindre B ; un clic rattache et la session y passe",
  inRollback(async () => {
    const { a, b, teacher, open, join, attached, confirm, token } = await setup()
    expect((await teacher.get(`/api/i/${token}`)).json).toEqual({ redirect: `/teachers/schools/join/${token}` })
    expect((await open(token)).json).toEqual(confirm(token, { inviter: null, channel: "direction" }))
    expect(await attached(), "rien n'est écrit à l'ouverture").toEqual([[a.id, true]])

    expect((await join(token)).json).toEqual({
      redirect: "/teachers/classrooms",
      flash: { kind: "notice", message: "Vous avez rejoint Collège Saint-Michel. Sélectionnez vos classes." },
    })
    expect(await attached()).toEqual([
      [a.id, true],
      [b.id, false],
    ])
    expect(await currentSchools(teacher.user)).toEqual([b.id])
    expect(await auditsOf("school.changed")).toMatchObject([{ metadata: { change: "teacher_joined", via: "direction" } }])
    // ME-06 : la voie d'arrivée ne change pas, aucune demande n'est créée.
    expect(await joinedVia(teacher.user)).toBe("standard")
    expect(await db().selectFrom("school_join_requests").select("id").execute()).toEqual([])
  }),
)

it(
  "le lien d'un collègue le nomme",
  inRollback(async () => {
    const { b, open, confirm } = await setup()
    const { user } = await signInAs("teacher", { first_name: "Awa", last_name: "Traoré" }, { schoolId: b.id })
    const token = await schoolTokenOf(user)
    expect((await open(token)).json).toEqual(confirm(token, { inviter: "Awa Traoré", channel: "colleague" }))
  }),
)

it(
  "déjà dans B, plafond, parrainage : l'écran le dit, à l'ouverture (200) comme à l'envoi (422), et rien n'est écrit",
  inRollback(async () => {
    const { b, teacher, open, join, attached, token } = await setup()
    const sponsor = await referralTokenOf((await signInAs("teacher", {}, { schoolId: b.id })).user)
    expect([(await open(sponsor)).json.stage, (await join(sponsor)).status, (await attached()).length]).toEqual(["sponsor", 422, 1])

    await addSchool(teacher.user, b)
    const already = { stage: "already", token, errors: {}, schoolName: b.name, schoolPublicId: b.public_id }
    expect((await open(token)).json).toEqual(already)
    const refusal = await join(token)
    expect([refusal.status, refusal.json, (await attached()).length]).toEqual([422, already, 2])

    await addSchool(teacher.user, await create("schools"))
    const fourth = (await create("schools")).team_invite_token
    const limit = { stage: "limit", token: fourth, errors: {} }
    expect((await open(fourth)).json).toEqual(limit)
    const full = await join(fourth)
    expect([full.status, full.json, (await attached()).length]).toEqual([422, limit, 3])
  }),
)

it(
  "ME-16 : un jeton inconnu, un établissement inactif, un collègue anonymisé : « Ce lien n'est plus valable », en 200",
  inRollback(async () => {
    const { b, open } = await setup()
    const inactive = await create("schools", { status: "inactive" })
    const { user: gone } = await signInAs("teacher", { anonymized_at: new Date() }, { schoolId: b.id })
    for (const token of ["0123456789ab", inactive.direction_invite_token, await schoolTokenOf(gone)]) {
      const { status, json } = await open(token)
      expect([status, json]).toEqual([200, { stage: "invalid", token, errors: {} }])
    }
  }),
)

it(
  "ME-03 : l'établissement qui l'a retiré montre la même carte ; l'envoi répond que le lien n'est plus valable",
  inRollback(async () => {
    const { a, b, teacher, open, join, attached, token } = await setup()
    await detach(teacher.user, b)
    expect((await open(token)).json.stage).toBe("confirm")
    const { status, json } = await join(token)
    expect([status, json, await attached()]).toEqual([422, { stage: "invalid", token, errors: {} }, [[a.id, true]]])
  }),
)

it(
  "un élève, une direction ou l'équipe ne rejoignent pas ; le lien les ramène à leur accueil",
  inRollback(async () => {
    const { token } = await setup()
    const refusals = { visitor: 401, student: 403, school_admin: 403, team: 403 }
    for (const method of ["GET", "POST"] as const) await expectRights(`${method} /api/teachers/schools/join/${token}`, refusals)
    for (const role of ["student", "school_admin", "team"] as const) {
      const { redirect } = (await (await signInAs(role)).get<{ redirect: string }>(`/api/i/${token}`)).json
      expect(redirect, role).not.toContain("/teachers/schools/join")
    }
  }),
)

it(
  "au-delà de 10 ouvertures par minute : 429, à l'envoi aussi ; rien n'est lu ni écrit",
  inRollback(async () => {
    const { a, open, join, attached, token } = await setup()
    for (let index = 0; index < 10; index++) expect((await open(token)).status).toBe(200)
    expect([(await open(token)).status, (await join(token)).status, await attached()]).toEqual([429, 429, [[a.id, true]]])
  }),
)
