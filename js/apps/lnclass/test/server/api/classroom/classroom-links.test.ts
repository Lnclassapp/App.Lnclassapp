import { db } from "@lnclass/db"
import { JoinCode } from "@lnclass/domain/classroom/entities/join-code"
import { describe, expect } from "vitest"
import type { ClassroomModel } from "#contracts/classroom/classrooms.ts"
import linkShares from "#server/api/classroom/classroom-link-shares.routes.ts"
import links from "#server/api/classroom/classroom-links.routes.ts"
import classrooms from "#server/api/classroom/classrooms.routes.ts"
import { student, update } from "../../../assessment/queries/support.ts"
import { databaseAt, teacherOf, test } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, events, expectRights, signInAs, testApp, visitor } from "../../../support/index.ts"
import { teaching } from "./assigning-support.ts"

databaseAt("2026-10-12T10:00:00Z")
testApp([links, linkShares, classrooms])

type Classroom = { id: number; public_id: string }
const change = (client: Client, classroom: Classroom) => client.patch(`/api/classrooms/${classroom.public_id}/link`)
const share = (client: Client, classroom: Classroom, body = {}) =>
  client.post<{ redirect?: string }>(`/api/classrooms/${classroom.public_id}/link-shares`, body)
const secrets = ({ id }: Classroom) =>
  db().selectFrom("classrooms").select(["link_token", "join_code"]).where("id", "=", id).executeTakeFirstOrThrow()
const linkOf = async (client: Client, classroom: Classroom) =>
  (await client.get<ClassroomModel>(`/api/classrooms/${classroom.public_id}`)).json.link
const archive = ({ id }: Classroom) => update("classrooms", id, { status: "archived", archived_at: new Date() })

describe("PATCH /classrooms/:public_id/link", () => {
  test("IL-11, CA-7 : nouveau jeton et nouveau code, l'avis, et l'ancien n'ouvre plus rien ; un collègue lit le même", async () => {
    const { school, classroom, teacher } = await teaching()
    const colleague = await teacherOf({ school, classrooms: [classroom] })
    const before = await secrets(classroom)
    const client = await clientFor(teacher)
    const { status, json, text } = await change(client, classroom)
    expect([status, json]).toEqual([200, { flash: { kind: "notice", message: expect.stringMatching(/lien/i) } }])
    expect(text).not.toContain(before.link_token)

    const after = await secrets(classroom)
    expect(after.link_token).toMatch(/^[0-9a-f]{12}$/)
    expect(after.link_token).not.toBe(before.link_token)
    expect(after.join_code).not.toBe(before.join_code)
    for (const reader of [client, await clientFor(colleague)])
      expect(await linkOf(reader, classroom)).toMatchObject({
        joinUrl: `http://localhost/c/${after.link_token}`,
        joinCode: JoinCode.display(after.join_code),
      })
  })

  test("IL-12 : l'équipe et la direction de l'établissement changent le lien", async () => {
    const { school, classroom } = await teaching()
    for (const client of [await signInAs("team"), await signInAs("school_admin", {}, { schoolId: school.id })]) {
      const { link_token } = await secrets(classroom)
      expect((await change(client, classroom)).status).toBe(200)
      expect((await secrets(classroom)).link_token).not.toBe(link_token)
    }
  })

  test("IL-12 : autre enseignant ou autre direction 404, élève 403, visiteur 401, classe archivée 403 ; rien ne change", async () => {
    const { school, classroom, teacher } = await teaching()
    const before = await secrets(classroom)
    await expectRights(`PATCH /api/classrooms/${classroom.public_id}/link`, { visitor: 401, student: 403, teacher: 404, school_admin: 404 })
    expect((await change(await clientFor(await teacherOf({ school })), classroom)).status).toBe(404)
    expect((await change(await clientFor(await student(classroom.id)), classroom)).status).toBe(403)
    await expectRights("PATCH /api/classrooms/inconnue/link", { team: 404 })
    await archive(classroom)
    expect((await change(await clientFor(teacher), classroom)).status).toBe(403)
    expect(await secrets(classroom)).toEqual(before)
  })
})

describe("POST /classrooms/:public_id/link-shares", () => {
  test("écrit class_link_shared une fois par jour et mène à wa.me avec la classe et son lien, jamais une adresse reçue", async () => {
    const { classroom, teacher } = await teaching("3ème B")
    await student(classroom.id, { first_name: "Zoé", last_name: "Bamba" })
    const client = await clientFor(teacher)
    await share(client, classroom)
    const { status, json } = await share(client, classroom, { url: "https://evil.example/" })
    expect(status).toBe(200)
    const { host, searchParams } = new URL(json.redirect ?? "")
    const message = searchParams.get("text")
    expect(host).toBe("wa.me")
    expect(message).toContain("3ème B")
    expect(message).toContain(`http://localhost/c/${classroom.link_token}`)
    expect(message).not.toMatch(/Zoé|Bamba|evil/)
    expect(await events("class_link_shared")).toMatchObject([
      { user_id: teacher.id, classroom_id: classroom.id, properties: { channel: "whatsapp", kind: "classroom" } },
    ])
  })

  test("la direction de l'établissement partage aussi", async () => {
    const { school, classroom } = await teaching()
    const { json } = await share(await signInAs("school_admin", {}, { schoolId: school.id }), classroom)
    expect(json.redirect).toMatch(/^https:\/\/wa\.me\//)
  })

  test("élève 403, enseignant d'une autre classe 404, visiteur 401, classe archivée ou inconnue 404 : rien n'est écrit", async () => {
    const { school, classroom, teacher, newClassroom } = await teaching()
    const colleague = await teacherOf({ school, classrooms: [await newClassroom()] })
    expect((await share(await clientFor(await student(classroom.id)), classroom)).status).toBe(403)
    expect((await share(await clientFor(colleague), classroom)).status).toBe(404)
    expect((await share(visitor(), classroom)).status).toBe(401)
    const client = await clientFor(teacher)
    expect((await share(client, { id: 0, public_id: "inconnue0000" })).status).toBe(404)
    await archive(classroom)
    expect((await share(client, classroom)).status).toBe(404)
    expect(await events("class_link_shared")).toEqual([])
  })
})
