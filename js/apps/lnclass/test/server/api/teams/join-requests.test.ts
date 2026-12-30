import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/teams/join-requests.routes.ts"
import { attach, school, teacher } from "../../../school/queries/support.ts"
import { clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, outsiders, seen, update } from "./structure-support.ts"

withDatabase()
testApp(routes)

async function setup() {
  const lycee = await school({ name: "Lycée Classique d'Abidjan" })
  const awa = await teacher({ school: null, first_name: "Awa", last_name: "Koné", contact: "0501020304" })
  const request = await create("school_join_requests", { school_id: lycee.id, teacher_id: awa.id, status: "pending" })
  const path = (of = lycee.public_id, id = request.public_id) => `/api/teams/schools/${of}/join-requests/${id}` as const
  const row = () => db().selectFrom("school_join_requests").selectAll().where("id", "=", request.id).executeTakeFirstOrThrow()
  const attachments = () =>
    db().selectFrom("teacher_schools").select(["school_id", "primary"]).where("teacher_id", "=", awa.id).orderBy("id").execute()
  const back = (kind: string, message: string) => ({
    status: 200,
    json: { redirect: `/teams/schools/${lycee.public_id}`, flash: { kind, message } },
  })
  return { lycee, awa, path, row, attachments, back }
}

it(
  "CP-12 : « Valider » rattache l'enseignant, tracé, et ramène à la fiche",
  inRollback(async () => {
    const { lycee, path, row, attachments, back } = await setup()
    const member = await signInAs("team")
    expect(seen(await member.patch(path(), { decision: "approve" }))).toEqual(back("notice", "Awa Koné est rattaché(e) à l'établissement."))
    expect(await attachments()).toEqual([{ school_id: lycee.id, primary: true }])
    expect(await row()).toMatchObject({ status: "approved", decided_by_id: member.user.id, decided_via: "team" })
    expect(await audits()).toMatchObject([{ action: "school.changed", metadata: { change: "join_request_approved" } }])
  }),
)

it(
  "CP-12 : « Refuser » refuse, tracé ; une seconde décision dit qu'elle est déjà prise",
  inRollback(async () => {
    const { path, row, attachments, back } = await setup()
    const member = await signInAs("team")
    expect(seen(await member.patch(path(), { decision: "reject" }))).toEqual(back("notice", "La demande de Awa Koné est refusée."))
    expect((await row()).status).toBe("rejected")
    expect(await audits()).toMatchObject([{ metadata: { change: "join_request_rejected" } }])
    expect(seen(await member.patch(path(), { decision: "approve" }))).toEqual(back("alert", "Cette demande a déjà été traitée."))
    expect(await attachments()).toEqual([])
  }),
)

type World = Awaited<ReturnType<typeof setup>>
it.each<[string, (world: World) => Promise<unknown>, string]>([
  [
    "B-014 : déjà rattaché entre-temps",
    async ({ awa }) => attach(awa, await school(), { primary: true }),
    "Cet enseignant est déjà rattaché à un établissement : la demande reste en attente.",
  ],
  [
    "B-015 : école inactive",
    ({ lycee }) => update("schools", lycee, { status: "inactive" }),
    "Cet établissement n'est plus actif : la demande ne peut pas être validée.",
  ],
  [
    "B-015 : départ ouvert",
    ({ awa, lycee }) => create("teacher_school_departures", { teacher_id: awa.id, school_id: lycee.id }),
    "Cet enseignant a quitté cet établissement : la demande ne peut pas être validée.",
  ],
])("%s : dit pourquoi, la demande reste en attente", async (_title, change, message) => {
  await inRollback(async () => {
    const world = await setup()
    await change(world)
    const before = await world.attachments()
    expect(seen(await (await signInAs("team")).patch(world.path(), { decision: "approve" }))).toEqual(world.back("alert", message))
    expect((await world.row()).status).toBe("pending")
    expect(await world.attachments()).toEqual(before)
  })()
})

it(
  "une demande inconnue ou d'un autre établissement donne 404 ; une décision inconnue ou absente, 422",
  inRollback(async () => {
    const { lycee, path, row } = await setup()
    const member = await signInAs("team")
    const elsewhere = await school()
    for (const wrong of [path(lycee.public_id, "inconnue"), path(elsewhere.public_id), path("inconnu")])
      expect((await member.patch(wrong, { decision: "approve" })).status).toBe(404)
    for (const body of [{ decision: "maybe" }, {}]) expect((await member.patch(path(), body)).status).toBe(422)
    expect((await row()).status).toBe("pending")
    expect(await audits()).toEqual([])
  }),
)

it(
  "l'équipe seule : un collègue de l'établissement est refusé",
  inRollback(async () => {
    const { lycee, path, row } = await setup()
    await expectRights(`PATCH ${path()}`, { ...outsiders, team: 200 }, { body: { decision: "approve" } })
    const colleague = await clientFor(await teacher({ school: lycee }))
    expect((await colleague.patch(path(), { decision: "approve" })).status).toBe(403)
    expect((await row()).status).toBe("pending")
  }),
)
