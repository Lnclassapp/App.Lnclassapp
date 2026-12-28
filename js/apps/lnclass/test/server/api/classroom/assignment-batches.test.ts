import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import type { SentBatchReply } from "#contracts/classroom/assignment-batches.ts"
import routes from "#server/api/classroom/assignment-batches.routes.ts"
import { clientFor, events, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { assigned, assignTo, clock, daysOf, knowDays, teaching } from "./assigning-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => clock())
afterEach(() => {
  vi.useRealTimers()
})

async function setup() {
  const given = await teaching("3e 1")
  await knowDays(given.teacher, given.classroom)
  const exercises: Awaited<ReturnType<typeof given.newExercise>>[] = []
  for (let rank = 1; rank <= 4; rank++) exercises.push(await given.newExercise(`Exercice ${rank}`))
  const ids = exercises.map(({ public_id }) => public_id)
  const client = await clientFor(given.teacher)
  const path = `/api/classrooms/${given.classroom.public_id}/assignment_batches` as const
  const send = (exercise_public_ids: unknown, more: object = {}) =>
    client.post<SentBatchReply & { flash: object }>(path, { exercise_public_ids, ...more })
  return { ...given, exercises, ids, client, path, send }
}
const refused = (message: string) => ({ status: 422, json: { flash: { kind: "alert", message, title: "Action refusée" } } })
const COUNT = "Choisissez entre 1 et 10 exercices."

it(
  "quatre exercices : un seul envoi, pour la prochaine séance, un seul fait d'usage",
  inRollback(async () => {
    const { classroom, teacher, exercises, ids, send } = await setup()
    const { status, json } = await send(ids)
    const rows = await assigned()
    const message = "C’est fait — 4 exercices assignés à 3e 1, à rendre jeudi 8 oct."
    expect(status).toBe(200)
    expect(json).toEqual({
      classroomPublicId: classroom.public_id,
      classroomName: "3e 1",
      message,
      skipped: null,
      created: exercises.map(({ public_id, title }, index) => ({
        exercisePublicId: public_id,
        title,
        assignmentPublicId: rows[index]?.public_id,
        dueOn: "2026-10-08",
      })),
      flash: { kind: "notice", message },
    })
    expect(new Set(rows.map(({ batch_public_id }) => batch_public_id)).size).toBe(1)
    expect(rows.every((row) => row.status === "active" && row.assigned_by_id === teacher.id)).toBe(true)
    expect(await events("assignment_created")).toHaveLength(1)
  }),
)

it(
  "déjà assigné : nommé et écarté ; tout déjà assigné : rien de créé ; deux fois le même compte une fois",
  inRollback(async () => {
    const { classroom, exercises, ids, send } = await setup()
    await assignTo(classroom, exercises[0] as { id: number })
    const twice = await send([ids[0], ids[1], ids[1]])
    expect(twice.json).toMatchObject({
      message: "C’est fait — 1 exercice assigné à 3e 1, à rendre jeudi 8 oct.",
      skipped: "Déjà assigné : Exercice 1.",
    })
    expect(await assigned()).toHaveLength(2)

    const all = await send([ids[0], ids[1]])
    expect(all).toMatchObject({ status: 200, json: { message: null, created: [], skipped: "Déjà assigné : Exercice 1, Exercice 2." } })
    expect(all.json.flash).toEqual({ kind: "info", message: "Déjà assigné : Exercice 1, Exercice 2." })
  }),
)

it(
  "ni liste, ni de 1 à 10 exercices : 422, rien d'écrit ; dix passent",
  inRollback(async () => {
    const { ids, send, newExercise } = await setup()
    const many = [...ids]
    for (let rank = 5; rank <= 11; rank++) many.push((await newExercise(`Exercice ${rank}`)).public_id)
    for (const sent of [[], null, undefined, ids[0], { a: ids[0] }, many, Array.from({ length: 200 }, (_, rank) => `id${rank}`)])
      expect(await send(sent)).toMatchObject(refused(COUNT))
    expect(await assigned()).toEqual([])
    expect((await send(many.slice(0, 10))).status).toBe(200)
    expect(await assigned()).toHaveLength(10)
  }),
)

it(
  "un exercice inconnu, en brouillon, d'une leçon retirée ou d'un autre niveau : 422, rien d'écrit même pour les bons",
  inRollback(async () => {
    const { ids, send, newExercise, level, material } = await setup()
    const draft = await newExercise("Brouillon")
    await db().updateTable("exercises").set({ status: "draft" }).where("id", "=", draft.id).execute()
    const hidden = await create("courses", { status: "draft", level_id: level.id, series_id: null, material_id: material.id })
    const orphan = await create("exercises", { status: "published", course_id: hidden.id, essential_id: null })
    const unknown = "Un exercice choisi n'existe plus ou n'est plus publié. Videz la sélection, puis choisissez-le de nouveau."
    for (const bad of ["inconnu", draft.public_id, orphan.public_id]) expect(await send([ids[0], bad])).toMatchObject(refused(unknown))

    const elsewhere = await (await teaching("Tle D", "Maths")).newExercise("Ailleurs")
    expect(await send([ids[0], elsewhere.public_id])).toMatchObject(
      refused("Ce contenu n'est pas du niveau de la classe : ses élèves ne pourraient pas l'ouvrir."),
    )
    expect(await assigned()).toEqual([])
  }),
)

it(
  "les jours cochés à l'envoi sont gardés, et seulement si l'envoi écrit quelque chose",
  inRollback(async () => {
    const { teacher, classroom, exercises, ids, send } = await setup()
    expect(await send(["inconnu"], { weekdays: ["2"] })).toMatchObject({ status: 422 })
    const changed = "La prochaine séance a changé. Rouvrez la feuille pour vérifier la date."
    expect(await send([ids[0]], { weekdays: ["2"], expected_due_on: "2026-10-08" })).toMatchObject(refused(changed))
    await assignTo(classroom, exercises[0] as { id: number })
    expect((await send([ids[0]], { weekdays: ["2"] })).status).toBe(200)
    expect(await daysOf(teacher)).toEqual([1, 4])

    expect((await send([ids[1], ids[2]], { weekdays: ["2", "5"], expected_due_on: "2026-10-06" })).status).toBe(200)
    expect((await assigned()).slice(1).map(({ due_on }) => due_on)).toEqual(["2026-10-06", "2026-10-06"])
    expect(await daysOf(teacher)).toEqual([2, 5])
  }),
)

it(
  "sans jours de séance : 422, dit où les choisir",
  inRollback(async () => {
    const { ids, send } = await setup()
    await db().deleteFrom("classroom_session_days").execute()
    expect(await send([ids[0]])).toMatchObject(refused("Choisissez au moins un jour de séance dans le panneau avant d’assigner."))
    expect(await assigned()).toEqual([])
  }),
)

it(
  "droits : l'enseignant de la classe seul ; classe archivée 403, inconnue 404",
  inRollback(async () => {
    const { school, teacher, ids, client, path, newClassroom } = await setup()
    const body = { exercise_public_ids: [ids[0]] }
    const rights = { visitor: 401, student: 403, school_admin: 403, team: 403, teacher: 403 }
    await expectRights(`POST ${path}`, rights, { body, options: { schoolId: school.id } })
    const closed = await newClassroom({ status: "archived" })
    await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: closed.id })
    expect((await client.post(`/api/classrooms/${closed.public_id}/assignment_batches`, body)).status).toBe(403)
    expect((await client.post("/api/classrooms/inconnue/assignment_batches", body)).status).toBe(404)
    expect(await assigned()).toEqual([])
  }),
)
