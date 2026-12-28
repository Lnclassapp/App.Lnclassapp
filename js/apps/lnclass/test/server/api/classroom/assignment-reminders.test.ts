import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import type { ReminderReply } from "#contracts/classroom/assignment-reminders.ts"
import routes from "#server/api/classroom/assignment-reminders.routes.ts"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { teacherOf } from "../../../classroom/queries/reads-support.ts"
import { clientFor, events, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { assignTo, clock } from "./assigning-support.ts"
import { assignedClassroom } from "./follow-up-support.ts"

withDatabase()
beforeAll(() => testApp(routes))
beforeEach(() => clock("2026-10-12T09:00:00Z"))
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const messageOf = (redirect: string): string => {
  const { origin, searchParams } = new URL(redirect)
  expect(origin).toBe("https://wa.me")
  return searchParams.get("text") ?? ""
}

it(
  "WhatsApp avec le devoir, l'échéance et le lien, sans nom d'élève ; reminder_sent est écrit ; une destination envoyée est ignorée",
  inRollback(async () => {
    const { client, pathOf, teacher, classroom, assignment, exercise } = await assignedClassroom()
    const evil = "https://evil.example/"
    const body = { url: evil, to: evil, redirect: evil, remind_url: evil, destination: evil }
    const { status, json } = await client.post<ReminderReply>(`${pathOf()}/reminder?redirect=${evil}`, body)
    expect(status).toBe(200)
    expect(Object.keys(json)).toEqual(["redirect"])
    expect(messageOf(json.redirect)).toBe(
      `3ème B : pensez au devoir « La méiose », à rendre le jeu. 8 oct.. Ouvrez-le ici : http://localhost/exercises/${exercise.public_id}`,
    )
    const [event, ...others] = await events("reminder_sent")
    expect(others).toEqual([])
    expect(event).toMatchObject({ user_id: teacher.id, classroom_id: classroom.id })
    expect(event?.properties).toEqual({ assignment_id: assignment.id, count: 1, channel: "whatsapp" })
  }),
)

it(
  "sans échéance, le message ne dit pas « à rendre »",
  inRollback(async () => {
    const { client, pathOf, classroom, newExercise } = await assignedClassroom()
    const free = await assignTo(classroom, await newExercise("Sans date"))
    const message = messageOf((await client.post<ReminderReply>(`${pathOf(free.public_id)}/reminder`)).json.redirect)
    expect(message).toContain("Sans date")
    expect(message).not.toContain("à rendre")
  }),
)

it(
  "sans élève à relancer : retour au suivi, rien d'écrit",
  inRollback(async () => {
    const { client, pathOf, classroom, assignment } = await assignedClassroom()
    await db().deleteFrom("classroom_students").execute()
    const reply = await client.post(`${pathOf()}/reminder`)
    expect(reply.json).toEqual({ redirect: `/classrooms/${classroom.public_id}/assignments/${assignment.public_id}` })
    expect(await events("reminder_sent")).toEqual([])
  }),
)

it(
  "dix relances par minute et par compte, puis 429",
  inRollback(async () => {
    const { client, pathOf } = await assignedClassroom()
    for (let count = 1; count <= 10; count++) expect((await client.post(`${pathOf()}/reminder`)).status).toBe(200)
    expect((await client.post(`${pathOf()}/reminder`)).status).toBe(429)
    expect(await events("reminder_sent")).toHaveLength(10)
  }),
)

it(
  "droits et 404 : rien d'écrit",
  inRollback(async () => {
    const { client, pathOf, school, classroom, teacher, assignment, newClassroom, newExercise } = await assignedClassroom()
    const rights = { visitor: 401, student: 403, school_admin: 403, team: 403, teacher: 403 }
    await expectRights(`POST ${pathOf()}/reminder`, rights, { options: { schoolId: school.id } })
    const otherMaterial = await clientFor(await teacherOf({ school, classrooms: [classroom] }))
    expect((await otherMaterial.post(`${pathOf()}/reminder`)).status).toBe(403)

    const closed = await newClassroom({ status: "archived" })
    await create("teacher_classrooms", { teacher_id: teacher.id, classroom_id: closed.id })
    const inClosed = await assignTo(closed, await newExercise("Fermé"))
    for (const path of [pathOf("inconnu"), pathOf(assignment.public_id, "inconnue"), pathOf(inClosed.public_id, closed.public_id)])
      expect((await client.post(`${path}/reminder`)).status, path).toBe(404)
    vi.spyOn(AssignmentFollowUpQuery.prototype, "call").mockResolvedValue(null)
    expect((await client.post(`${pathOf()}/reminder`)).status).toBe(404)
    expect(await events("reminder_sent")).toEqual([])
  }),
)
