import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/school-admin/level-archivals.routes.ts"
import { testApp, withDatabase } from "../../../support/index.ts"
import { audits, classroomOf, daysAgo, enrol, refusal, seen, structure, update } from "../teams/structure-support.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/school/level-archivals"
const SIXTH = { level: "6eme" }
const done = (message: string) => ({ status: 200, json: { flash: { kind: "notice", message } } })

async function setup() {
  const base = await structure()
  const { open } = base
  const active = await Promise.all([1, 2, 3, 4, 5].map((number) => open(`6ème ${number}`)))
  for (const classroom of active) await enrol(classroom)
  const archived = await open("6ème 6", "6eme", { status: "archived", archived_at: daysAgo(20) })
  const statuses = async () => (await Promise.all(active.map(classroomOf))).map(({ status }) => status)
  const head = (position?: Parameters<typeof direction>[1]) => direction(base.school, position)
  return { ...base, active, archived, statuses, head }
}
const all = (status: string) => Array(5).fill(status)

it(
  "les 5 classes actives archivées, élèves gardés, la déjà archivée intacte, un seul événement",
  inRollback(async () => {
    const { school, levels, archived, statuses, head } = await setup()
    const admin = await head()
    expect(seen(await admin.post(PATH, SIXTH))).toEqual(done("5 classes de 6ème archivées."))
    expect(await statuses()).toEqual(all("archived"))
    expect((await classroomOf(archived)).archived_at).toEqual(archived.archived_at)
    expect(await db().selectFrom("classroom_students").select("id").where("left_at", "is", null).execute()).toHaveLength(5)
    expect(await audits()).toEqual([
      {
        action: "school.changed",
        actor_id: admin.user.id,
        subject_type: "School",
        subject_id: school.id,
        metadata: { change: "level_archived", level_id: levels["6eme"].id, classrooms_count: 5 },
      },
    ])
  }),
)

it(
  "les autres niveaux, établissements et années restent",
  inRollback(async () => {
    const { schoolWith, open, head } = await setup()
    const others = [
      await open("5ème 1", "5eme"),
      await open("6ème 1", "6eme", { school_id: (await schoolWith()).id }),
      await open("6ème 9", "6eme", { school_year: "2020-2021" }),
    ]
    expect((await (await head()).post(PATH, SIXTH)).status).toBe(200)
    expect((await Promise.all(others.map(classroomOf))).map(({ status }) => status)).toEqual(Array(3).fill("active"))
  }),
)

it(
  "une seule classe : au singulier ; puis plus rien à archiver, un conflit sans écriture",
  inRollback(async () => {
    const { open, head } = await setup()
    await open("5ème 1", "5eme")
    const admin = await head()
    expect(seen(await admin.post(PATH, { level: "5eme" }))).toEqual(done("1 classe de 5ème archivée."))
    expect(seen(await admin.post(PATH, { level: "5eme" }))).toEqual(
      refusal(422, "info", "Ce niveau n'a aucune classe active à archiver.", true),
    )
    expect(await audits()).toHaveLength(1)
  }),
)

it(
  "un niveau inconnu, absent ou une liste : 404, rien n'est écrit",
  inRollback(async () => {
    const { statuses, head } = await setup()
    const admin = await head()
    for (const body of [{ level: "7eme" }, {}, { level: ["6eme"] }]) expect((await admin.post(PATH, body)).status).toBe(404)
    expect(await statuses()).toEqual(all("active"))
    expect(await audits()).toEqual([])
  }),
)

it(
  "ED-30 : établissement inactif, ou fonction de vie scolaire : 403, rien n'est écrit",
  inRollback(async () => {
    const { school, statuses, head } = await setup()
    expect((await (await head("secretary")).post(PATH, SIXTH)).status).toBe(403)
    await update("schools", school, { status: "inactive" })
    expect((await (await head()).post(PATH, SIXTH)).status).toBe(403)
    expect(await statuses()).toEqual(all("active"))
    expect(await audits()).toEqual([])
  }),
)

it(
  "élève, enseignant, équipe et direction sans établissement : 403 ; visiteur : 401",
  inRollback(async () => {
    const { statuses } = await setup()
    await expectOwnSchoolOnly(`POST ${PATH}`, SIXTH)
    expect(await statuses()).toEqual(all("active"))
  }),
)
