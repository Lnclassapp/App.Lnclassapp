import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import courses from "#server/api/catalog/courses.routes.ts"
import assignments from "#server/api/classroom/assignments.routes.ts"
import teacherHomes from "#server/api/classroom/teacher-homes.routes.ts"
import selections from "#server/api/classroom/teaching-selections.routes.ts"
import teachings from "#server/api/classroom/teachings.routes.ts"
import pendingAccounts from "#server/api/identity/pending-accounts.routes.ts"
import pendingSchoolJoins from "#server/api/identity/pending-school-joins.routes.ts"
import vouches from "#server/api/school/join-request-vouches.routes.ts"
import { type Client, clientFor, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { clock, teaching } from "../classroom/assigning-support.ts"
import { attachments, detach } from "../identity/teacher-support.ts"

/** La confirmation entre enseignants ne bloque jamais un enseignant (décision du porteur). */
withDatabase()
beforeAll(() => testApp([courses, assignments, teacherHomes, teachings, selections, pendingAccounts, pendingSchoolJoins, vouches]))
beforeEach(() => clock())
afterEach(() => void vi.useRealTimers())

const BLOCKED = { redirect: "/account/pending" }
type Given = Awaited<ReturnType<typeof teaching>>

const account = async (client: Client) => (await client.get<PendingAccountModel>("/api/account/pending")).json
const join = (client: Client, school: { public_id: string }) =>
  client.post<{ redirect?: string }>("/api/account/pending/school", { school_public_id: school.public_id })

/** Il choisit sa classe, assigne un exercice et ouvre les leçons. */
async function works(client: Client, given: Given) {
  const classroom = `/api/teachers/classrooms/${given.classroom.public_id}`
  expect((await client.get("/api/teachers")).status).toBe(200)
  expect((await client.get("/api/teachers/classrooms")).json).not.toEqual(BLOCKED)
  expect((await client.post(`${classroom}/teaching`)).status).toBe(200)
  const exercise = await given.newExercise("Méiose")
  const assigned = await client.post(`/api/classrooms/${given.classroom.public_id}/assignments`, {
    assignable_type: "Exercise",
    assignable_key: exercise.public_id,
    weekdays: ["1"],
  })
  expect(assigned.status).toBe(200)
  const lessons = await client.get("/api/courses")
  expect(lessons.status).toBe(200)
  expect(lessons.json).not.toEqual(BLOCKED)
}

/** Une ancienne demande : un compte sans rattachement, et sa demande restée en attente. */
async function oldRequest(school: { id: number }) {
  const client = await signInAs("teacher", { first_name: "Awa", last_name: "Koné" }, { schoolId: null })
  const request = await create("school_join_requests", { teacher_id: client.user.id, school_id: school.id })
  return { user: client.user, request, client }
}

describe("la confirmation entre enseignants ne bloque pas", () => {
  it(
    "un enseignant rattaché, que personne n'a confirmé, travaille tout de suite, même avec des collègues en attente",
    inRollback(async () => {
      const given = await teaching()
      await oldRequest(given.school)
      const client = await clientFor(given.teacher)
      const home = (await client.get<TeacherHomeModel>("/api/teachers")).json
      expect(home.pendingColleagues?.requests.map(({ name }) => name)).toEqual(["Awa Koné"])
      await works(client, given)
    }),
  )

  it(
    "un établissement pas encore actif ne retient pas l'enseignant qui y est rattaché",
    inRollback(async () => {
      const given = await teaching()
      await db().updateTable("schools").set({ status: "inactive" }).where("id", "=", given.school.id).execute()
      await works(await clientFor(given.teacher), given)
    }),
  )

  it(
    "ancienne demande : l'écran propose de rejoindre sans attendre ; son choix fait, il travaille",
    inRollback(async () => {
      const given = await teaching()
      const { user, client } = await oldRequest(given.school)
      expect((await client.get("/api/teachers/classrooms")).json).toEqual(BLOCKED)
      expect(await account(client)).toMatchObject({ stage: "school_join", pendingAt: given.school.name, rejectedBy: null })
      expect(await attachments(user.id)).toEqual([])

      expect((await join(client, given.school)).json.redirect).toBe("/teachers")
      expect(await attachments(user.id)).toEqual([[given.school.id, true]])
      expect((await client.get("/api/account/pending")).json).toEqual({ redirect: "/teachers" })
      await works(client, given)
    }),
  )

  it(
    "ancienne demande d'un établissement pas encore actif : il en rejoint un autre",
    inRollback(async () => {
      const closed = await create("schools", { status: "inactive" })
      const given = await teaching()
      const { user, client } = await oldRequest(closed)
      expect((await join(client, closed)).status).toBe(422)
      expect((await join(client, given.school)).json.redirect).toBe("/teachers")
      expect(await attachments(user.id)).toEqual([[given.school.id, true]])
      await works(client, given)
    }),
  )

  it(
    "rattaché, il disparaît des « Collègues en attente », où la confirmation échouerait toujours",
    inRollback(async () => {
      const given = await teaching()
      const colleague = await clientFor(given.teacher)
      const elsewhere = await create("schools")
      const { client, request } = await oldRequest(given.school)
      await join(client, elsewhere)

      expect((await colleague.get<TeacherHomeModel>("/api/teachers")).json.pendingColleagues).toBeNull()
      expect((await colleague.post(`/api/teachers/join-requests/${request.public_id}/vouch`)).status).toBe(422)
    }),
  )

  it(
    "confirmé par un collègue pendant qu'il attend : l'écran d'attente le conduit à son accueil",
    inRollback(async () => {
      const given = await teaching()
      const { client, request } = await oldRequest(given.school)
      const colleague = await clientFor(given.teacher)
      expect((await colleague.post(`/api/teachers/join-requests/${request.public_id}/vouch`)).status).toBe(200)
      expect((await client.get("/api/account/pending")).json).toEqual({ redirect: "/teachers" })
      await works(client, given)
    }),
  )

  it(
    "retiré par son établissement : il ne le rejoint pas, demande en attente ou non",
    inRollback(async () => {
      const given = await teaching()
      const { user, client } = await oldRequest(given.school)
      await detach(user, given.school)
      expect((await join(client, given.school)).status).toBe(422)
      expect(await attachments(user.id)).toEqual([])
      expect((await client.get("/api/teachers/classrooms")).json).toEqual(BLOCKED)
    }),
  )

  it(
    "refusé par l'équipe : il reste arrêté, et le refus est dit",
    inRollback(async () => {
      const given = await teaching()
      const { client, request } = await oldRequest(given.school)
      await db()
        .updateTable("school_join_requests")
        .set({ status: "rejected", decided_at: new Date(), decided_via: "team" })
        .where("id", "=", request.id)
        .execute()
      expect((await client.get("/api/teachers/classrooms")).json).toEqual(BLOCKED)
      expect(await account(client)).toMatchObject({ stage: "school_join", rejectedBy: given.school.name, pendingAt: null })
    }),
  )
})
