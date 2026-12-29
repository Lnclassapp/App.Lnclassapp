import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { StudyRoomPilotsModel } from "#contracts/teams/study-room-pilots.ts"
import studyRoomPilots from "#server/api/teams/study-room-pilots.routes.ts"
import { createClassroom, createLevel, createSeries } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(studyRoomPilots)

const PATH = "/api/teams/study-room-pilot"
const SAVED = { kind: "notice", message: "Périmètre du pilote mis à jour." }
const test = (title: string, work: () => Promise<void>): void => it(title, inRollback(work))
const isOpen = async (table: "levels" | "classrooms", id: number): Promise<boolean> =>
  (await db().selectFrom(table).select("study_room_pilot").where("id", "=", id).executeTakeFirstOrThrow()).study_room_pilot

test("réservé aux admins de l'équipe ; une valeur inconnue est refusée", async () => {
  const level = await createLevel()
  const body = { scope: "level", key: level.slug, enabled: "1" }
  await expectRights(`GET ${PATH}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 })
  await expectRights(`PATCH ${PATH}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 }, { body })

  const field = await signInAs("team", { team_role: "field" })
  expect([(await field.get(PATH)).status, (await field.patch(PATH, body)).status]).toEqual([403, 403])
  const admin = await signInAs("team")
  for (const wrong of [{ enabled: "anything" }, { enabled: undefined }, { enabled: "constructor" }, { scope: "school" }])
    expect(await admin.patch(PATH, { ...body, ...wrong }), JSON.stringify(wrong)).toMatchObject({ status: 422, json: { error: "invalid" } })
  expect((await admin.patch(PATH, { ...body, key: [level.slug] })).status).toBe(404)
  expect(await isOpen("levels", level.id)).toBe(false)
})

test("un admin choisit un établissement, puis ouvre et ferme une classe", async () => {
  const school = await create("schools", { name: "Lycée Exemple" })
  const classroom = await createClassroom({ school_id: school.id, name: "Tle D 1" })
  await createClassroom({ school_id: school.id, status: "archived" })
  await createClassroom()
  const admin = await signInAs("team")
  const back = `/teams/study-room-pilot?school=${school.public_id}`
  const listed = async () => (await admin.get<StudyRoomPilotsModel>(`/api${back}`)).json
  const target = { key: classroom.public_id, name: "Tle D 1", enabledByLevel: false }
  expect(await listed()).toMatchObject({ school: school.public_id, classrooms: [{ ...target, enabled: false }] })

  const body = { scope: "classroom", key: classroom.public_id }
  expect((await admin.patch(PATH, { ...body, enabled: "1", school: school.public_id })).json).toEqual({ redirect: back, flash: SAVED })
  expect((await listed()).classrooms).toEqual([{ ...target, enabled: true }])
  const audits = db().selectFrom("audit_events").select("actor_id").where("action", "=", "study_room.pilot_changed")
  expect(await audits.where("subject_id", "=", classroom.id).execute()).toEqual([{ actor_id: admin.user.id }])

  expect((await admin.patch(PATH, { ...body, enabled: "0" })).json).toEqual({ redirect: "/teams/study-room-pilot", flash: SAVED })
  expect(await isOpen("classrooms", classroom.id)).toBe(false)
})

test("sans établissement choisi, aucune classe ; niveaux par position, établissements actifs par nom", async () => {
  const [last, first] = [await createLevel("Tle", 2), await createLevel("6ème", 1)]
  const school = await create("schools", { name: "Zeta" })
  await create("schools", { name: "Fermé", status: "inactive" })
  await createClassroom({ school_id: school.id, level_id: last.id, series_id: (await createSeries()).id })
  await create("schools", { name: "Alpha" })
  const { json } = await (await signInAs("team")).get<StudyRoomPilotsModel>(`${PATH}?school=`)
  expect([json.school, json.classrooms, json.schools.map(({ name }) => name)]).toEqual([null, [], ["Alpha", "Zeta"]])
  expect(json.levels.map(({ key }) => key)).toEqual([first.slug, last.slug])
})

test("ouvrir un niveau ne touche pas ses classes, mais l'écran le dit", async () => {
  const level = await createLevel()
  const school = await create("schools")
  const classroom = await createClassroom({ school_id: school.id, level_id: level.id })
  const admin = await signInAs("team")
  expect((await admin.patch(PATH, { scope: "level", key: level.slug, enabled: "1" })).status).toBe(200)
  expect([await isOpen("levels", level.id), await isOpen("classrooms", classroom.id)]).toEqual([true, false])
  const { json } = await admin.get<StudyRoomPilotsModel>(`${PATH}?school=${school.public_id}`)
  expect(json.classrooms).toMatchObject([{ enabled: false, enabledByLevel: true }])
})

test("une classe archivée ne s'ouvre pas", async () => {
  const classroom = await createClassroom({ status: "archived" })
  const reply = await (await signInAs("team")).patch(PATH, { scope: "classroom", key: classroom.public_id, enabled: "1" })
  expect([reply.status, await isOpen("classrooms", classroom.id)]).toEqual([404, false])
})
