import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/teams/level-archivals.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, classroomOf, daysAgo, outsiders, refusal, seen, structure } from "./structure-support.ts"

withDatabase()
testApp(routes)

const path = (school: { public_id: string }) => `/api/teams/schools/${school.public_id}/level-archivals` as const
const NOTHING = refusal(422, "info", "Ce niveau n'a aucune classe active à archiver.", true)

async function setup() {
  const { school, open } = await structure()
  const active = await Promise.all([1, 2, 3, 4, 5].map((number) => open(`6ème ${number}`)))
  const archived = await open("6ème 6", "6eme", { status: "archived", archived_at: daysAgo(2) })
  return { school, active, archived, fifth: await open("5ème 1", "5eme") }
}

it(
  "seule l'équipe archive un niveau",
  inRollback(async () => {
    const { school, active } = await setup()
    await expectRights(`POST ${path(school)}`, { ...outsiders, team: 200 }, { body: { level: "6eme" } })
    expect((await Promise.all(active.map(classroomOf))).map(({ status }) => status)).toEqual(Array(5).fill("active"))
    expect(await audits()).toEqual([])
  }),
)

it(
  "établissement ou niveau inconnu : 404",
  inRollback(async () => {
    const { school } = await setup()
    const member = await signInAs("team")
    expect((await member.post(path({ public_id: "inconnu" }), { level: "6eme" })).status).toBe(404)
    expect((await member.post(path(school), { level: "inconnu" })).status).toBe(404)
    expect((await member.post(path(school), { level: ["6eme"] })).status).toBe(404)
    expect(await audits()).toEqual([])
  }),
)

it(
  "les 5 classes actives archivées, la déjà archivée et l'autre niveau intacts, un seul événement ; puis plus rien à archiver",
  inRollback(async () => {
    const { school, active, archived, fifth } = await setup()
    const member = await signInAs("team")
    const done = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })
    expect(seen(await member.post(path(school), { level: "6eme" }))).toEqual(done("5 classes archivées."))
    expect((await Promise.all(active.map(classroomOf))).map(({ status }) => status)).toEqual(Array(5).fill("archived"))
    expect((await classroomOf(archived)).archived_at).toEqual(archived.archived_at)
    expect((await classroomOf(fifth)).status).toBe("active")
    expect(await audits()).toMatchObject([{ metadata: { change: "level_archived", classrooms_count: 5 } }])

    expect(seen(await member.post(path(school), { level: "6eme" }))).toEqual(NOTHING)
    expect(await audits()).toHaveLength(1)
    expect(seen(await member.post(path(school), { level: "5eme" }))).toEqual(done("1 classe archivée."))
  }),
)
