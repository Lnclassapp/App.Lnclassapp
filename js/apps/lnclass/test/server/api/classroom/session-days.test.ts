import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import routes from "#server/api/classroom/session-days.routes.ts"
import { clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { assigned, assignTo, clock, daysOf, knowDays, teaching } from "./assigning-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => clock())
afterEach(() => {
  vi.useRealTimers()
})

async function setup() {
  const given = await teaching("3ème B")
  await knowDays(given.teacher, given.classroom)
  const client = await clientFor(given.teacher)
  const path = `/api/classrooms/${given.classroom.public_id}/session_days` as const
  return { ...given, client, path }
}

it(
  "la fenêtre rend les jours connus et la date du serveur",
  inRollback(async () => {
    const { client, path, classroom } = await setup()
    expect((await client.get(`${path}/edit`)).json).toEqual({
      classroomPublicId: classroom.public_id,
      classroomName: "3ème B",
      weekdays: [1, 4],
      today: "2026-10-05",
    })
  }),
)

it(
  "une classe enregistrée avec samedi se lit sans lui et se réenregistre",
  inRollback(async () => {
    const { client, path, teacher, classroom } = await setup()
    await create("classroom_session_days", { teacher_id: teacher.id, classroom_id: classroom.id, weekday: 6 })
    expect(await client.get(`${path}/edit`)).toMatchObject({ status: 200, json: { weekdays: [1, 4] } })
    expect((await client.patch(path, { weekdays: ["1", "4"] })).status).toBe(200)
    expect(await daysOf(teacher)).toEqual([1, 4])
  }),
)

it(
  "enregistrer remplace les jours et garde les échéances déjà données",
  inRollback(async () => {
    const { client, path, teacher, classroom, newExercise } = await setup()
    await assignTo(classroom, await newExercise("Méiose"), { due_on: "2026-10-08" })
    const reply = await client.patch(path, { weekdays: ["", "2", "5"] })
    expect(reply).toMatchObject({ status: 200, json: { flash: { kind: "notice", message: "Jours de séance enregistrés." } } })
    expect(await daysOf(teacher)).toEqual([2, 5])
    expect((await assigned())[0]?.due_on).toBe("2026-10-08")
  }),
)

it.each([
  [[""], "Cochez au moins un jour."],
  [["6"], "Choisissez des jours du lundi au vendredi."],
  [["1", "6"], "Choisissez des jours du lundi au vendredi."],
  [["7"], "Choisissez des jours du lundi au vendredi."],
  [["1", "dimanche"], "Choisissez des jours du lundi au vendredi."],
])("%j : 422, les jours restent", (weekdays, message) =>
  inRollback(async () => {
    const { client, path, teacher } = await setup()
    expect(await client.patch(path, { weekdays })).toMatchObject({ status: 422, json: { errors: { weekdays: [message] } } })
    expect(await daysOf(teacher)).toEqual([1, 4])
  })(),
)

it(
  "droits : l'enseignant de la classe seul ; classe archivée : 404 pour la fenêtre, 403 à l'envoi ; inconnue : 404 ; mal formé : 400",
  inRollback(async () => {
    const { school, teacher, client, path, newClassroom } = await setup()
    const body = { weekdays: ["2"] }
    const rights = { visitor: 401, student: 403, school_admin: 403, team: 403, teacher: 403 }
    await expectRights(`GET ${path}/edit`, rights, { options: { schoolId: school.id } })
    await expectRights(`PATCH ${path}`, rights, { body, options: { schoolId: school.id } })

    const closed = await newClassroom({ status: "archived" })
    await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: closed.id })
    expect((await client.get(`/api/classrooms/${closed.public_id}/session_days/edit`)).status).toBe(404)
    expect((await client.patch(`/api/classrooms/${closed.public_id}/session_days`, body)).status).toBe(403)
    expect((await client.get("/api/classrooms/inconnue/session_days/edit")).status).toBe(404)
    expect((await client.patch("/api/classrooms/inconnue/session_days", body)).status).toBe(404)
    for (const wrong of [{}, { weekdays: "2" }]) expect((await client.patch(path, wrong)).status).toBe(400)
    expect(await daysOf(teacher)).toEqual([1, 4])
  }),
)
