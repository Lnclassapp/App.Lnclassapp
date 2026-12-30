import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#server/api/classroom/teacher-homes.routes.ts"
import vouches from "#server/api/school/join-request-vouches.routes.ts"
import { type Client, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { attachments } from "../identity/teacher-support.ts"

withDatabase()
beforeAll(() => void testApp([vouches, teacherHomes]))

const done = (name: string) => ({ flash: { kind: "notice", message: `${name} est validé(e). Vous êtes son parrain ou sa marraine.` } })
const vouch = (client: Client, request: { public_id: string }) => client.post(`/api/teachers/join-requests/${request.public_id}/vouch`)
const requestOf = ({ id }: { id: number }) =>
  db().selectFrom("school_join_requests").selectAll().where("id", "=", id).executeTakeFirstOrThrow()

async function setup() {
  const school = await create("schools", { name: "Lycée Classique d'Abidjan" })
  const sponsor = await signInAs("teacher", { first_name: "Yao" }, { schoolId: school.id })
  const ask = async (first_name: string, last_name: string) => {
    const { user } = await signInAs("teacher", { first_name, last_name }, { schoolId: null })
    return { user, request: await create("school_join_requests", { school_id: school.id, teacher_id: user.id }) }
  }
  return { school, sponsor, ask, ...(await ask("Awa", "Koné")) }
}

it(
  "CP-13 : l'accueil d'un collègue liste la demande, sans le numéro ; « Je confirme » rattache et la ligne disparaît",
  inRollback(async () => {
    const { school, sponsor, user, request, ask } = await setup()
    const other = await ask("Koffi", "Yao")
    const pending = async () => {
      const { json, text } = await sponsor.get<TeacherHomeModel>("/api/teachers")
      return { names: json.pendingColleagues?.requests.map(({ name }) => name), text }
    }
    const before = await pending()
    expect(before.names).toEqual(["Awa Koné", "Koffi Yao"])
    expect(before.text).not.toContain(user.contact)

    expect((await vouch(sponsor, request)).json).toEqual(done("Awa Koné"))
    expect(await attachments(user.id)).toEqual([[school.id, true]])
    const referrals = await db().selectFrom("referrals").select(["referrer_id", "source"]).where("referee_id", "=", user.id).execute()
    expect(referrals).toEqual([{ referrer_id: sponsor.user.id, source: "sponsor" }])
    expect(await requestOf(request)).toMatchObject({ status: "approved", decided_via: "sponsor", decided_by_id: sponsor.user.id })

    expect((await pending()).names).toEqual(["Koffi Yao"])
    expect((await vouch(sponsor, other.request)).json).toEqual(done("Koffi Yao"))
    expect((await pending()).names).toBeUndefined()
  }),
)

it(
  "m5 : la demande d'un autre établissement et une demande inconnue : le même 404",
  inRollback(async () => {
    const { sponsor, request } = await setup()
    expect((await vouch(await signInAs("teacher"), request)).status).toBe(404)
    expect((await vouch(sponsor, { public_id: "inconnue" })).status).toBe(404)
    expect((await requestOf(request)).status).toBe("pending")
  }),
)

it(
  "une demande déjà traitée : une notification le dit, en 422",
  inRollback(async () => {
    const { sponsor, request } = await setup()
    const decided = { status: "approved", decided_at: new Date(), decided_via: "team" }
    await db().updateTable("school_join_requests").set(decided).where("id", "=", request.id).execute()
    const { status, json } = await vouch(sponsor, request)
    expect([status, json]).toEqual([422, { flash: { kind: "warning", message: "Cette demande a déjà été traitée." } }])
  }),
)

it(
  "l'équipe, une direction et un élève sont refusés ; rien ne change",
  inRollback(async () => {
    const { request } = await setup()
    const refusals = { visitor: 401, student: 403, school_admin: 403, team: 403 }
    await expectRights(`POST /api/teachers/join-requests/${request.public_id}/vouch`, refusals)
    expect((await requestOf(request)).status).toBe("pending")
  }),
)
