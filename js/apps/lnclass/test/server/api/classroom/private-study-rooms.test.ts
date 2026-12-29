import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { PrivateStudyRoomModel } from "#contracts/classroom/private-study-rooms.ts"
import type { GuestStudyRoomModel, InvitationPreviewModel } from "#contracts/classroom/study-room-invitations.ts"
import type { StudyRoomsModel } from "#contracts/classroom/study-rooms.ts"
import { t } from "#i18n/server.ts"
import privateStudyRooms from "#server/api/classroom/private-study-rooms.routes.ts"
import studyRoomInvitations from "#server/api/classroom/study-room-invitations.routes.ts"
import studyRooms from "#server/api/classroom/study-rooms.routes.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { createClassroom } from "../../../catalog/queries/support.ts"
import { clientFor, events, expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { HOME, invitationsOf, issue, JOIN, membershipsOf, PRIVATE, privateRoom, studentIn, teacherIn, test } from "./study-rooms-support.ts"

const probe = (router: Router): void => void router.get("/api/probe", open(), (c) => c.json({}))
withDatabase()
testApp([studyRooms, privateStudyRooms, studyRoomInvitations, probe], {
  // La page appelle l'API de sa propre adresse, comme le fait l'écran.
  async pages(request, { apiFetch }) {
    const { pathname, search } = new URL(request.url)
    const { status } = await apiFetch(`/api${pathname}${search}`)
    return new Response("<!doctype html>", { status, headers: { "Content-Type": "text/html" } })
  },
})

const MINUTE = 60_000
const roomCount = async (): Promise<number> => (await db().selectFrom("private_study_rooms").select("id").execute()).length
const UNAVAILABLE = { errors: { base: ["Cette invitation ou cet accès est indisponible."] } }

describe("droits", () => {
  it(
    "les salles privées sont à l'élève seul",
    inRollback(async () => {
      const refused = { visitor: 401, teacher: 403, school_admin: 403, team: 403 }
      await expectRights(`POST ${PRIVATE}`, { ...refused, student: 403 }, { body: { name: "Maths" } }) // hors pilote
      await expectRights(`GET ${PRIVATE}/inconnue`, { ...refused, student: 404 })
      await expectRights(`POST ${PRIVATE}/inconnue/invitations`, { ...refused, student: 404 }, { body: { role: "student" } })
      await expectRights(`DELETE ${PRIVATE}/inconnue/invitations/x`, { ...refused, student: 404 })
      await expectRights(`PATCH ${PRIVATE}/inconnue/membres/x`, { ...refused, student: 404 }, { body: { operation: "remove" } })
      await expectRights(`GET ${JOIN}`, { visitor: 200, student: 200, teacher: 200, school_admin: 200, team: 200 })
    }),
  )

  test("un champ envoyé en liste vaut un champ absent, comme permit", async () => {
    const { owner, room } = await privateRoom()
    const rooms = await roomCount()
    const answers = [
      [await owner.post(PRIVATE, { name: ["Maths"] }), await owner.post(PRIVATE, {})],
      [await owner.post(JOIN, { code: ["0123456789abcdef"] }), await owner.post(JOIN, {})],
      [
        await owner.post(`${PRIVATE}/${room.public_id}/invitations`, { role: ["student"] }),
        await owner.post(`${PRIVATE}/${room.public_id}/invitations`, {}),
      ],
    ]
    for (const [listed, absent] of answers) {
      expect(listed?.status).not.toBe(400)
      expect([listed?.status, listed?.json]).toEqual([absent?.status, absent?.json])
    }
    expect([await roomCount(), await invitationsOf(room)]).toEqual([rooms, []])
  })

  test("un code valide n'ouvre ni une autre salle, ni la gestion, ni les invitations", async () => {
    const { owner, room } = await privateRoom()
    const code = await issue(owner, room, "student")
    const student = await studentIn()
    await student.post(JOIN, { code })
    const { status, json, headers } = await student.get<PrivateStudyRoomModel>(`${PRIVATE}/${room.public_id}`)
    expect([status, headers.get("Cache-Control")]).toEqual([200, "no-store"])
    expect(json).toMatchObject({ canManage: false, isOwner: false, invitations: [], members: [{ publicId: null }] })

    const other = await create("private_study_rooms", { owner_id: (await create("users")).id, name: "Autre salle" })
    expect((await student.get(`${PRIVATE}/${other.public_id}`)).status).toBe(404)
    expect((await student.post(`${PRIVATE}/${room.public_id}/invitations`, { role: "student" })).status).toBe(404)
  })

  it.each(["student", "teacher"] as const)("invitation %s : seul un élève devient membre", (role) =>
    inRollback(async () => {
      const { classroom, owner, room } = await privateRoom()
      const code = await issue(owner, room, role, "Mme Koffi")
      const reply = await (await teacherIn(classroom)).post(JOIN, { code })
      // Un compte enseignant peut activer l'accès invité, jamais une place d'élève.
      expect(reply.status).toBe(role === "teacher" ? 200 : 403)
      expect(await membershipsOf(room)).toEqual([])
    })(),
  )
})

describe("créer et gérer une salle", () => {
  test("un élève du pilote nomme sa salle, un autre ne peut pas", async () => {
    const { owner } = await privateRoom()
    const created = await owner.post(PRIVATE, { name: "  Mathématiques   ensemble " })
    const room = await db()
      .selectFrom("private_study_rooms")
      .selectAll()
      .where("name", "=", "Mathématiques ensemble")
      .executeTakeFirstOrThrow()
    expect(created.json).toEqual({ redirect: `/salle-de-revision/privees/${room.public_id}` })
    expect((await owner.get<PrivateStudyRoomModel>(`${PRIVATE}/${room.public_id}`)).json).toEqual({
      publicId: room.public_id,
      name: "Mathématiques ensemble",
      ownerName: "Awa Koné",
      members: [],
      canManage: true,
      isOwner: true,
      invitations: [],
    })

    const before = await roomCount()
    expect((await (await studentIn(await createClassroom())).post(PRIVATE, { name: "Hors pilote" })).status).toBe(403)
    expect(await roomCount()).toBe(before)
  })

  test("salle sans nom, enseignant sans nom et geste inconnu : refusés", async () => {
    const { owner, room } = await privateRoom()
    const path = `/salle-de-revision/privees/${room.public_id}`
    const alert = (key: string) => ({ kind: "alert", message: t(`classroom.private_study_rooms.${key}.invalid`) })
    for (const name of ["   ", "a".repeat(81)])
      expect((await owner.post(PRIVATE, { name })).json).toEqual({ redirect: "/salle-de-revision", flash: alert("create") })
    for (const body of [{ role: "teacher", guest_name: " " }, { role: "team" }, {}])
      expect((await owner.post(`/api${path}/invitations`, body)).json).toEqual({ redirect: path, flash: alert("issue") })
    expect([await roomCount(), await invitationsOf(room)]).toEqual([1, []])

    const student = await studentIn()
    await student.post(JOIN, { code: await issue(owner, room, "student") })
    expect(await owner.patch(`/api${path}/membres/${student.user.public_id}`, { operation: "ban" })).toMatchObject({
      status: 422,
      json: { error: "invalid" },
    })
    expect(await membershipsOf(room)).toMatchObject([{ admin: false, revoked_at: null }])
  })

  test("nommer un admin, puis retirer un membre : ses anciens liens ne le ramènent pas", async () => {
    const { owner, room } = await privateRoom()
    const code = await issue(owner, room, "student")
    const student = await studentIn()
    await student.post(JOIN, { code })
    const path = `/salle-de-revision/privees/${room.public_id}`
    const member = `/api${path}/membres/${student.user.public_id}`

    expect((await owner.patch(member, { operation: "promote" })).json).toEqual({ redirect: path })
    expect(await membershipsOf(room)).toMatchObject([{ admin: true }])
    await issue(student, room, "student")
    expect((await student.get<PrivateStudyRoomModel>(`/api${path}`)).json).toMatchObject({ canManage: true, isOwner: false })
    expect((await student.patch(member, { operation: "demote" })).status).toBe(403) // le créateur seul

    expect((await owner.patch(member, { operation: "remove" })).json).toEqual({ redirect: path })
    expect(await membershipsOf(room)).toMatchObject([{ admin: false, revoked_at: expect.any(Date) }])
    expect((await student.get(`/api${path}`)).status).toBe(404)
    expect((await student.post(JOIN, { code })).status).toBe(403)
  })

  test("l'invitation : le code une seule fois, et jamais pour un enseignant", async () => {
    const { owner, room } = await privateRoom()
    const path = `${PRIVATE}/${room.public_id}`
    const student = await owner.post<Record<string, unknown>>(`${path}/invitations`, { role: "student" })
    const teacher = await owner.post<Record<string, unknown>>(`${path}/invitations`, { role: "teacher", guest_name: "  Mme   Koffi " })
    expect(student.json).toEqual({
      link: expect.stringMatching(/^http:\/\/localhost\/salle-de-revision\/rejoindre\?code=[0-9a-f]{16}$/),
      code: expect.stringMatching(/^[0-9a-f]{16}$/),
      expiresAt: expect.any(String),
    })
    expect(teacher.json).toEqual({ link: expect.stringMatching(/\?code=[0-9a-f]{48}$/), code: null, expiresAt: expect.any(String) })

    const stored = await invitationsOf(room)
    const { json, text } = await owner.get<PrivateStudyRoomModel>(path)
    expect(json.invitations.map(({ guestName }) => guestName)).toEqual([null, "Mme Koffi"])
    for (const secret of [student.json.code, ...stored.map(({ code_digest }) => code_digest)]) expect(text).not.toContain(secret)
  })
})

describe("rejoindre une salle", () => {
  test("le lien survit à la connexion et ouvre la salle à un élève d'ailleurs, sans ouvrir la classe", async () => {
    const { classroom, owner, room } = await privateRoom()
    const code = await issue(owner, room, "student")
    const browser = visitor()
    const preview = await browser.get<InvitationPreviewModel>(`${JOIN}?code=${code}`)
    expect(preview.json).toEqual({ code, guest: false })
    expect([preview.headers.get("Referrer-Policy"), preview.headers.get("Cache-Control")]).toEqual(["no-referrer", "no-store"])
    expect((await browser.post(JOIN, { code })).json).toEqual({ redirect: "/login" })
    expect(browser.cookies.get("pending_study_room_invitation")).not.toContain(code)

    const student = await studentIn(await createClassroom())
    for (const [name, value] of browser.cookies) student.cookies.set(name, value)
    expect((await student.get<InvitationPreviewModel>(JOIN)).json).toEqual({ code, guest: false })
    const redirect = `/salle-de-revision/privees/${room.public_id}`
    for (const typed of [code, ` ${code.toUpperCase()} `]) expect((await student.post(JOIN, { code: typed })).json).toEqual({ redirect })
    expect(student.cookies.has("pending_study_room_invitation")).toBe(false)
    expect(await membershipsOf(room)).toHaveLength(1)

    const home = await student.get<StudyRoomsModel>(HOME)
    expect(home.json).toMatchObject({ classrooms: [], privateRooms: [{ publicId: room.public_id }] })
    expect((await student.get(`${HOME}/classe/${classroom.public_id}`)).status).toBe(404)
  })

  test("sans code, ou pour un visiteur au cookie en attente : le code est à saisir", async () => {
    const { owner, room } = await privateRoom()
    const browser = visitor()
    await browser.post(JOIN, { code: await issue(owner, room, "student") })
    for (const path of [JOIN, `${JOIN}?code=%20`]) expect((await browser.get(path)).json, path).toEqual({ code: null, guest: false })
  })

  test("le lien d'un enseignant sert une fois, et n'ouvre qu'une salle", async () => {
    const { owner, room } = await privateRoom()
    const code = await issue(owner, room, "teacher", "Mme Koffi")
    const guest = visitor()
    expect((await guest.get(`${JOIN}?code=${code}`)).json).toEqual({ code, guest: true })
    expect(await invitationsOf(room)).toMatchObject([{ activated_at: null }])

    const users = async () => (await db().selectFrom("users").select("id").execute()).length
    const before = await users()
    const entered = await guest.post(JOIN, { code })
    const address = `/salle-de-revision/invite/${room.public_id}`
    expect([entered.json, await users()]).toEqual([{ redirect: address }, before])
    // Le cookie ne part que vers cette salle, page et API, et meurt avec l'invitation.
    const [invitation] = await invitationsOf(room)
    const cookies = entered.headers.getSetCookie().filter((cookie) => cookie.startsWith("study_room_guest="))
    expect(cookies.map((cookie) => cookie.slice(cookie.indexOf(";") + 2))).toEqual(
      [address, `/api${address}`].map((path) => `path=${path}; expires=${invitation?.expires_at.toUTCString()}; httponly; samesite=lax`),
    )
    expect((await guest.get<GuestStudyRoomModel>(`/api${address}`)).json).toEqual({
      publicId: room.public_id,
      name: room.name,
      guestName: "Mme Koffi",
    })

    const other = await create("private_study_rooms", { owner_id: (await create("users")).id, name: "Autre salle" })
    expect((await guest.get(`${HOME}/invite/${other.public_id}`)).status).toBe(404)
    expect((await guest.get(`${JOIN}?code=${code}`)).status).toBe(404)
    expect(await guest.post(JOIN, { code })).toMatchObject({ status: 404, json: UNAVAILABLE })
    expect((await guest.get(`${PRIVATE}/${room.public_id}`)).status).toBe(401)

    const revoked = await owner.delete(`${PRIVATE}/${room.public_id}/invitations/${invitation?.public_id}`)
    expect(revoked.json).toEqual({ redirect: `/salle-de-revision/privees/${room.public_id}` })
    expect((await guest.get(`/api${address}`)).status).toBe(404)
  })

  test("liens expirés, révoqués ou inconnus : même refus, lus ou envoyés", async () => {
    const { owner, room } = await privateRoom()
    const expired = await issue(owner, room, "student")
    await db()
      .updateTable("private_study_room_invitations")
      .set({ expires_at: new Date(Date.now() - MINUTE) })
      .execute()
    const revoked = await issue(owner, room, "student")
    await owner.delete(`${PRIVATE}/${room.public_id}/invitations/${(await invitationsOf(room))[1]?.public_id}`)

    const student = await studentIn()
    for (const code of [expired, revoked, "a".repeat(16)])
      for (const reply of [await student.get(`${JOIN}?code=${code}`), await student.post(JOIN, { code })])
        expect(reply).toMatchObject({ status: 404, json: UNAVAILABLE })
    expect((await visitor().get(`${HOME}/invite/inconnue`)).status).toBe(404)
  })

  test("vingt essais par minute et par adresse, lecture et envoi ensemble", async () => {
    const browser = visitor()
    for (let attempt = 1; attempt <= 10; attempt++) {
      expect((await browser.get(JOIN)).status).toBe(200)
      expect((await browser.post(JOIN, { code: "inconnu" })).status).toBe(404)
    }
    expect([(await browser.get(JOIN)).status, (await browser.post(JOIN, {})).status]).toEqual([429, 429])
  })

  test("la page d'une invitation reste hors des caches et des moteurs, et ne transmet pas son adresse", async () => {
    const { headers } = await visitor().get("/salle-de-revision/rejoindre", { headers: { Accept: "text/html" } })
    expect(["Cache-Control", "X-Robots-Tag", "Referrer-Policy"].map((name) => headers.get(name))).toEqual([
      "no-store",
      "noindex, nofollow",
      "no-referrer",
    ])
    expect((await visitor().get("/api/probe")).headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin")
  })
})

describe("faits d'usage", () => {
  test("study_room_created : élève, private, taille 1, sans le nom de la salle ; un refus n'écrit rien", async () => {
    const { classroom } = await privateRoom()
    const outsider = await studentIn(await createClassroom())
    const peer = await studentIn(classroom)
    await outsider.post(PRIVATE, { name: "Hors pilote" })
    await peer.post(PRIVATE, { name: "" })
    expect(await events("study_room_created")).toEqual([])

    await peer.post(PRIVATE, { name: "Mathématiques ensemble" })
    const room = await db().selectFrom("private_study_rooms").select("id").where("owner_id", "=", peer.user.id).executeTakeFirstOrThrow()
    expect(await events("study_room_created")).toMatchObject([
      {
        user_id: peer.user.id,
        role: "student",
        school_id: null,
        dedup_key: `srcreated:${room.id}`,
        properties: { kind: "private", size: 1 },
      },
    ])
  })

  test("study_room_joined : une fois par salle et par membre, avec la taille", async () => {
    const { owner, room } = await privateRoom()
    const code = await issue(owner, room, "student")
    const peer = await signInAs("student")
    for (let time = 0; time < 2; time++) await peer.post(JOIN, { code })
    const written = await events("study_room_joined")
    expect(written.map(({ user_id, role, dedup_key, properties }) => [user_id, role, dedup_key, properties])).toEqual([
      [peer.user.id, "student", `srjoin:private:${room.id}:${peer.user.id}`, { kind: "private", size: 2 }],
    ])
  })

  test("study_room_joined : rien pour le propriétaire, l'invité, un lien inconnu et un visiteur", async () => {
    const { owner, room } = await privateRoom()
    const code = await issue(owner, room, "student")
    const teacherCode = await issue(owner, room, "teacher", "Mme Koffi")
    expect((await owner.post(JOIN, { code })).status).toBe(200)
    const browser = visitor()
    const replies = [teacherCode, "inconnu", code].map((sent) => ({ code: sent }))
    const statuses = []
    for (const body of replies) statuses.push((await browser.post(JOIN, body)).status)
    expect(statuses).toEqual([200, 404, 200])
    expect(await events("study_room_joined")).toEqual([])
  })
})

test("un compte de l'équipe sans second facteur ne rejoint pas une salle d'élève", async () => {
  const { owner, room } = await privateRoom()
  const pending = await clientFor(await create("users", { role: "team" }), { isVerified: false })
  expect((await pending.post(JOIN, { code: await issue(owner, room, "student") })).status).toBe(403)
})
