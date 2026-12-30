import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import deletionRequests from "#server/api/teams/deletion-requests.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf, person, requestFor, requests, statusesOn } from "./accounts-support.ts"

withDatabase()
testApp(deletionRequests)
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-02T10:00:00Z") }))
afterEach(() => void vi.useRealTimers())

const LIST = "/api/teams/deletion-requests"
const path = (user: { public_id: string }) => `/api/teams/accounts/${user.public_id}/deletion-request`
const body = { requested_on: "2026-09-28" }

it(
  "sans demande, le bloc est vide et la fenêtre nomme l'élève ; enregistrée, la demande s'affiche et va au journal",
  inRollback(async () => {
    const [student, admin] = [await person(), await signInAs("team")]
    expect((await admin.get(path(student))).json).toEqual({ request: null })
    expect((await admin.get(`${path(student)}/new`)).json).toEqual({
      publicId: student.public_id,
      displayName: "Awa Koné",
      contact: student.contact,
      today: "2026-10-02",
    })

    expect(await admin.post(path(student), body)).toMatchObject({
      status: 200,
      json: { flash: { kind: "notice", message: "Demande de suppression de Awa Koné enregistrée." } },
    })

    expect(await requests()).toMatchObject([
      { user_id: student.id, requested_on: "2026-09-28", recorded_by_id: admin.user.id, status: "pending" },
    ])
    expect(await auditsOf("user.deletion_requested")).toEqual([
      { actor_id: admin.user.id, subject_type: "User", subject_id: student.id, metadata: body },
    ])
    expect((await admin.get(path(student))).json).toEqual({
      request: { requestedOn: "2026-09-28", dueOn: "2026-10-28", stage: "on_time" },
    })
  }),
)

it(
  "une date absente ou future est refusée sans rien écrire",
  inRollback(async () => {
    const [student, admin] = [await person(), await signInAs("team")]
    for (const [requested_on, message] of [
      ["", "Saisissez la date à laquelle la demande a été reçue."],
      ["2026-10-03", "La date de la demande ne peut pas être dans le futur."],
    ])
      expect(await admin.post(path(student), { requested_on })).toMatchObject({
        status: 422,
        json: { errors: { requested_on: [message] } },
      })
    expect(await requests()).toEqual([])
    expect(await auditsOf("user.deletion_requested")).toEqual([])
  }),
)

it(
  "une seconde demande est refusée tant qu'une autre attend",
  inRollback(async () => {
    const [student, admin] = [await person(), await signInAs("team")]
    await requestFor(student, "2026-09-01", admin.user)
    expect(await admin.post(path(student), body)).toMatchObject({
      status: 422,
      json: { errors: { base: ["Une demande de suppression est déjà en attente pour ce compte."] } },
    })
    expect(await requests()).toHaveLength(1)
  }),
)

it(
  "une demande en attente s'annule ; le bloc redevient vide, et l'annuler encore est introuvable",
  inRollback(async () => {
    const [student, admin] = [await person(), await signInAs("team")]
    await requestFor(student, "2026-09-06", admin.user)
    expect((await admin.get(path(student))).json).toMatchObject({ request: { dueOn: "2026-10-06", stage: "soon" } })

    expect(await admin.delete(path(student))).toMatchObject({
      status: 200,
      json: { flash: { message: "Demande de suppression de Awa Koné annulée." } },
    })

    expect(await requests()).toMatchObject([{ status: "cancelled", closed_by_id: admin.user.id, closed_at: expect.any(Date) }])
    expect((await admin.get(path(student))).json).toEqual({ request: null })
    expect((await admin.delete(path(student))).status).toBe(404)
    expect(await auditsOf("user.deletion_request_cancelled")).toMatchObject([{ metadata: { requested_on: "2026-09-06" } }])
  }),
)

it(
  "enseignant, membre de l'équipe, compte déjà supprimé ou inconnu : 404 partout",
  inRollback(async () => {
    const admin = await signInAs("team")
    for (const user of [
      await create("users", { role: "teacher" }),
      await create("users", { role: "team", team_role: "content" }),
      await create("users", { anonymized_at: new Date() }),
      { public_id: "inconnu" },
    ])
      expect(await statusesOn(admin, path(user), body)).toEqual([404, 404, 404, 404])
    expect(await requests()).toEqual([])
  }),
)

it(
  "seul l'admin de l'équipe enregistre, voit et annule : 403 pour les autres, sans rien écrire",
  inRollback(async () => {
    const student = await person()
    await requestFor(student, "2026-09-06", await create("users", { role: "team" }))
    await expectRights(`GET ${LIST}`, { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 })
    for (const client of [
      await signInAs("team", { team_role: "content" }),
      await signInAs("team", { team_role: "field" }),
      await signInAs("student"),
      await signInAs("teacher"),
      await signInAs("school_admin"),
    ]) {
      expect((await client.get(LIST)).status).toBe(403)
      expect(await statusesOn(client, path(student), body)).toEqual([403, 403, 403, 403])
    }
    expect(await requests()).toMatchObject([{ status: "pending" }])
    expect([...(await auditsOf("user.deletion_requested")), ...(await auditsOf("user.deletion_request_cancelled"))]).toEqual([])
  }),
)

it(
  "la liste montre les demandes en attente, la plus proche échéance d'abord",
  inRollback(async () => {
    const [student, admin] = [await person(), await signInAs("team")]
    expect((await admin.get(LIST)).json).toEqual({ requests: [] })
    const yao = await person({ first_name: "Yao", last_name: "Brou", contact: "0100000002" })
    await requestFor(student, "2026-09-20", admin.user)
    await requestFor(yao, "2026-09-01", admin.user)
    expect((await admin.get(LIST)).json).toEqual({
      requests: [
        {
          publicId: yao.public_id,
          displayName: "Yao Brou",
          contact: "0100000002",
          requestedOn: "2026-09-01",
          dueOn: "2026-10-01",
          stage: "late",
        },
        {
          publicId: student.public_id,
          displayName: "Awa Koné",
          contact: "0511223344",
          requestedOn: "2026-09-20",
          dueOn: "2026-10-20",
          stage: "on_time",
        },
      ],
    })
  }),
)

it(
  "l'échéance devient proche au 25e jour, en retard au 31e",
  inRollback(async () => {
    const student = await person()
    await requestFor(student, "2026-09-01", await create("users", { role: "team" }))
    for (const [today, stage] of [
      ["2026-09-25", "on_time"],
      ["2026-09-26", "soon"],
      ["2026-10-01", "soon"],
      ["2026-10-02", "late"],
    ] as const) {
      vi.setSystemTime(new Date(`${today}T10:00:00Z`))
      expect((await (await signInAs("team")).get(path(student))).json, today).toMatchObject({ request: { stage } })
    }
  }),
)
