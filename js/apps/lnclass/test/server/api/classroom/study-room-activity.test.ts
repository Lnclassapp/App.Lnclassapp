import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { describe, expect } from "vitest"
import type { StudyRoomSessionModel } from "#contracts/classroom/study-room-sessions.ts"
import { t } from "#i18n/server.ts"
import studyRoomReports from "#server/api/teams/study-room-reports.routes.ts"
import { clientFor, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import {
  accessWith,
  activity,
  activityRoutes,
  allMutes,
  allPosts,
  allReports,
  allSessions,
  customSession,
  expectFeedback,
  guestOf,
  inMinutes,
  last,
  publish,
  recre,
  recreOf,
  say,
  screenOf,
  sessionsOf,
  withQueue,
  withSecondAccess,
} from "./study-room-activity-support.ts"
import { invitationsOf, studentIn, test, travelTo } from "./study-rooms-support.ts"

withDatabase()
testApp([...activityRoutes, studyRoomReports])
const queue = withQueue()

const EVENING = new Date("2026-12-07T20:00:00Z")
const participationsOf = ({ id }: { id: number }) =>
  db().selectFrom("study_room_participations").selectAll().where("study_room_session_id", "=", id).orderBy("id").execute()
const UNKNOWN = "inconnue"
const postRow = async (id: number) => db().selectFrom("study_room_posts").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const hidePost = ({ id }: { id: number }) =>
  db()
    .updateTable("study_room_posts")
    .set({ hidden_at: new Date(Date.now() - 60_000) })
    .where("id", "=", id)
    .execute()

describe("les séances", () => {
  test("un élève publie un sujet libre ; un camarade s'inscrit une seule fois, et le professeur peut le retirer", async () => {
    const { student, peer, teacher, seances } = await activity()
    expect((await student.get(`${seances}/nouvelle`)).json).toMatchObject({ step: "form", source: null, canPickLesson: true })
    const session = await publish(student, seances)
    expect(session).toMatchObject({ organizer_id: student.user.id, title: "Révision du soir", exercise_public_ids: [] })
    expect(session.custom_questions).toMatchObject([{ type: "true_false" }])
    expect(await participationsOf(session)).toEqual([])
    expect(queue.scheduled).toMatchObject([{ payload: { sessionId: session.id }, at: session.ends_at }])

    const path = `${seances}/${session.public_id}`
    const shown = await peer.get<StudyRoomSessionModel>(path)
    expect(shown.headers.get("Cache-Control")).toBe("no-store")
    expect(shown.json).toMatchObject({ state: "waiting", instructions: "Prends ton cahier", canJoin: true, participants: [] })
    expect(shown.text).not.toContain("Une réponse réservée")
    for (const _ of [1, 2]) expect((await peer.post(`${path}/participation`)).json).toEqual({ redirect: screenOf(path) })
    expect(await participationsOf(session)).toMatchObject([{ student_id: peer.user.id, removed_at: null }])
    expect((await peer.get(path)).json).toMatchObject({ participation: "joined", canJoin: false, compose: null })

    await teacher.delete(`${path}/participants/${peer.user.public_id}`)
    expect(await participationsOf(session)).toMatchObject([{ removed_by_id: teacher.user.id }])
    expect((await peer.post(`${path}/participation`)).status).toBe(403)
    expect((await peer.get(path)).json).toMatchObject({ participation: "removed", canJoin: false })
  })

  test("un invité publie dans sa salle, pas ailleurs, ni après la révocation", async () => {
    const { student, classroom, room } = await activity()
    const guest = await guestOf(student, room)
    const [invitation] = await invitationsOf(room)
    const session = await publish(guest, sessionsOf("invite", room))
    expect(session).toMatchObject({ organizer_invitation_id: invitation?.id, organizer_id: null, private_study_room_id: room.id })
    expect((await guest.post(sessionsOf("classe", classroom), customSession())).status).toBe(401)

    await db().updateTable("private_study_room_invitations").set({ revoked_at: new Date() }).execute()
    expect((await guest.post(sessionsOf("invite", room), customSession())).status).toBe(404)
    expect((await guest.get(recreOf("invite", room))).status).toBe(404)
  })

  test("le professeur lit les participants ; seul un élève s'inscrit, seul un professeur retire, et une seule fois", async () => {
    const { student, peer, teacher, seances } = await activity()
    const session = await publish(student, seances)
    const path = `${seances}/${session.public_id}`
    const peerPath = `${path}/participants/${peer.user.public_id}`
    await peer.post(`${path}/participation`)
    expect((await peer.delete(peerPath)).status).toBe(403)

    const { json } = await teacher.get<StudyRoomSessionModel>(path)
    const { public_id, first_name, last_name } = peer.user
    expect(json).toMatchObject({
      participation: null,
      canJoin: false,
      participants: [{ publicId: public_id, name: `${first_name} ${last_name}` }],
    })
    expect((await teacher.post(`${path}/participation`)).status).toBe(403)
    expect((await teacher.delete(`${path}/participants/${(await studentIn()).user.public_id}`)).status).toBe(404)
    await teacher.delete(peerPath)
    const removedAt = last(await participationsOf(session)).removed_at
    expect(removedAt).not.toBeNull()
    travelTo(new Date(Date.now() + 60_000))
    expect((await teacher.delete(peerPath)).json).toEqual({ redirect: screenOf(path) })
    expect(last(await participationsOf(session)).removed_at).toEqual(removedAt)
    expect((await teacher.get(`${seances}/${UNKNOWN}`)).status).toBe(404)
  })

  test("s'inscrire : 404 si l'accès est perdu, 409 une fois la séance terminée", async () => {
    travelTo(EVENING)
    const { student, peer, seances } = await activity()
    const session = await publish(student, seances)
    const join = () => peer.post(`${seances}/${session.public_id}/participation`)
    expect((await withSecondAccess(() => null, join)).status).toBe(404)
    travelTo(session.ends_at)
    expect((await join()).status).toBe(409)
    expect(await participationsOf(session)).toEqual([])
  })

  test("une publication invalide, trop tardive ou dont l'accès est perdu n'écrit rien", async () => {
    const { student, seances } = await activity()
    const { ends_at: _, ...endless } = customSession()
    const flash = { kind: "alert", message: t("classroom.study_room_sessions.invalid") }
    for (const body of [
      customSession({ title: "" }),
      endless,
      customSession({ starts_at: "2026-02-30T10:00" }),
      customSession({ starts_at: "2026-13-01T10:00" }),
      customSession({ questions: Array.from({ length: 6 }, () => ({ type: "true_false", prompt: "Vrai ?", details: "" })) }),
    ])
      expect(await student.post(seances, body)).toMatchObject({ status: 422, json: { flash } })
    const send = () => student.post(seances, customSession())
    expect((await withSecondAccess(() => null, send)).status).toBe(404)
    const late = await withSecondAccess((access) => {
      travelTo(new Date(Date.now() + 20 * 60_000))
      return access
    }, send)
    expect(late).toMatchObject({ status: 422, json: { flash } })
    expect([await allSessions(), queue.scheduled]).toEqual([[], []])
  })

  test("les questions s'envoient aussi en liste", async () => {
    const { student, seances } = await activity()
    const session = await publish(student, seances, { questions: [{ type: "true_false", prompt: "Vrai ou faux ?", details: "" }] })
    expect(session.custom_questions).toMatchObject([{ prompt: "Vrai ou faux ?" }])
  })
})

describe("la Récré", () => {
  test("répond, freine les envois, se ferme au début d'une composition et rouvre à la fin", async () => {
    travelTo(EVENING)
    const { student, teacher, seances, recre: path } = await activity()
    const session = await publish(student, seances)
    expect((await say(student, path, "Annonce interdite", { post_kind: "announcement" })).status).toBe(403)
    expectFeedback(await say(student, path, "Premier message"), path, "saved")
    const first = last(await allPosts())
    expect(first).toMatchObject({ author_id: student.user.id, kind: "message" })
    expectFeedback(await say(student, path, "Trop vite"), path, "slow")
    expect(await allPosts()).toHaveLength(1)

    expectFeedback(await say(teacher, path, "Annonce du professeur", { post_kind: "announcement" }), path, "saved")
    await say(teacher, path, "Réponse", { reply_to: first.public_id })
    expect(last(await allPosts())).toMatchObject({ reply_to_id: first.id })
    expect(await recre(teacher, path)).toMatchObject({
      announcements: [{ body: "Annonce du professeur" }],
      messages: [{ body: "Premier message" }, { body: "Réponse", own: true, replyTo: { publicId: first.public_id } }],
    })

    travelTo(session.starts_at)
    expectFeedback(await say(teacher, path, "Composition commencée"), path, "closed")
    expect(await allPosts()).toHaveLength(3)
    expect(await recre(teacher, path)).toMatchObject({ closed: true, announcing: true })

    travelTo(session.ends_at)
    await say(teacher, path, "C’est fini", { subject: session.public_id })
    expect(last(await allPosts())).toMatchObject({ study_room_session_id: session.id })
    expect(await recre(teacher, path)).toMatchObject({ closed: false, announcing: false })
  })

  test("l'équipe traite un signalement, et le professeur suspend un élève", async () => {
    const { student, peer, teacher, recre: path } = await activity()
    await say(student, path, "Message à modérer")
    const message = last(await allPosts())
    const at = `${path}/${message.public_id}`
    expect((await peer.delete(at)).status).toBe(403)
    expectFeedback(await peer.post(`${at}/signalement`), path, "reported")
    expect(await allReports()).toMatchObject([{ reporter_id: peer.user.id }])
    expect(await events("study_room_reported")).toHaveLength(1)

    expectFeedback(await teacher.patch(`${at}/suspension`), path, "muted")
    expect(await allMutes()).toMatchObject([{ teacher_id: teacher.user.id, student_id: student.user.id }])
    expectFeedback(await say(student, path, "Message suspendu"), path, "suspended")
    expect(await allPosts()).toHaveLength(1)
    expect(await recre(student, path)).toMatchObject({ muted: true })

    const team = await signInAs("team")
    const reports = "/api/teams/study-room-reports"
    expect((await team.get(reports)).json).toMatchObject({ posts: [{ body: "Message à modérer" }] })
    await team.patch(`${reports}/${message.public_id}`, { operation: "hide" })
    expect(await postRow(message.id)).toMatchObject({ hidden_by_id: team.user.id })
    expect(await allReports()).toMatchObject([{ resolved_by_id: team.user.id }])
    expect(await recre(peer, path)).toMatchObject({ messages: [] })
  })

  test("un visiteur va se connecter, l'équipe donne d'abord son second facteur", async () => {
    const { recre: path } = await activity()
    expect(await visitor().get(path)).toMatchObject({ status: 401, json: { redirect: "/login" } })
    const { user } = await signInAs("team")
    const pending = await clientFor(user, { isVerified: false })
    expect((await pending.get(path)).json).toEqual({ redirect: "/identity/second-factor/enrollment/new" })
  })

  test("le champ vise le message auquel on répond, ou la séance dont on parle", async () => {
    const { student, peer, seances, recre: path } = await activity()
    const session = await publish(student, seances)
    await say(student, path, "Un message")
    const message = last(await allPosts())
    const reply = await recre(peer, `${path}?reply_to=${message.public_id}&subject=${session.public_id}`)
    expect(reply).toMatchObject({ replyTo: { publicId: message.public_id }, subject: null })
    expect(await recre(peer, `${path}?subject=${session.public_id}`)).toMatchObject({
      replyTo: null,
      subject: { publicId: session.public_id, title: "Révision du soir" },
    })
  })

  test("genre inconnu, texte vide, deux cibles ou cible inconnue : rien n'est écrit", async () => {
    const { student, teacher, recre: path } = await activity()
    expect((await say(student, path, "Genre inconnu", { post_kind: "poster" })).status).toBe(422)
    expectFeedback(await say(student, path, "   "), path, "invalid")
    expectFeedback(await say(student, path, "a".repeat(2_001)), path, "invalid")
    expectFeedback(await student.post(path, { post_kind: "message", body: ["Texte en liste"] }), path, "invalid")
    expectFeedback(await say(student, path, "Deux cibles", { reply_to: "x", subject: "y" }), path, "invalid")
    expect((await say(student, path, "Cible inconnue", { reply_to: UNKNOWN })).status).toBe(404)
    expect((await say(student, path, "Séance inconnue", { subject: UNKNOWN })).status).toBe(404)
    const targeted = await say(teacher, path, "Annonce ciblée", { post_kind: "announcement", reply_to: "x" })
    expectFeedback(targeted, path, "invalid")
    expect(await allPosts()).toEqual([])
  })

  test("un professeur masque un message ; masqué ou inconnu, il n'existe plus", async () => {
    const { student, teacher, recre: path } = await activity()
    await say(student, path, "Message à masquer")
    const message = last(await allPosts())
    const at = `${path}/${message.public_id}`
    expectFeedback(await teacher.delete(at), path, "saved")
    expect(await postRow(message.id)).toMatchObject({ hidden_by_id: teacher.user.id })
    expect((await teacher.delete(at)).status).toBe(404)
    expect((await teacher.delete(`${path}/inconnu`)).status).toBe(404)
  })

  test("un invité ne signale pas ; seul un professeur suspend, et seulement un élève", async () => {
    const { student, peer, teacher, classroom, room, recre: path } = await activity()
    const message = { kind: "message", author_id: student.user.id }
    const inside = await create("study_room_posts", { ...message, private_study_room_id: room.id, body: "Dans la salle privée" })
    const guest = await guestOf(student, room)
    expect((await guest.post(`${recreOf("invite", room)}/${inside.public_id}/signalement`)).status).toBe(403)
    expect(await allReports()).toEqual([])

    const official = await create("study_room_posts", { ...message, classroom_id: classroom.id, body: "Dans la classe" })
    const byTeacher = { ...message, author_id: teacher.user.id, classroom_id: classroom.id, body: "Du professeur" }
    const taught = await create("study_room_posts", byTeacher)
    expect((await peer.patch(`${path}/${official.public_id}/suspension`)).status).toBe(403)
    expect((await teacher.patch(`${path}/${taught.public_id}/suspension`)).status).toBe(403)
    expect(await allMutes()).toEqual([])
  })

  test("un accès perdu ou réduit entre l'entrée et le verrou arrête le geste", async () => {
    const { student, peer, teacher, classroom, recre: path } = await activity()
    await say(student, path, "Premier")
    const message = last(await allPosts())
    expect(
      (
        await withSecondAccess(
          () => null,
          () => say(peer, path, "Accès perdu"),
        )
      ).status,
    ).toBe(404)
    expect(await allPosts()).toHaveLength(1)

    const hide = () => teacher.delete(`${path}/${message.public_id}`)
    expect((await withSecondAccess(() => null, hide)).status).toBe(404)
    expect((await withSecondAccess((access) => accessWith(access, { moderator: false }), hide)).status).toBe(403)
    expect(await postRow(message.id)).toMatchObject({ hidden_at: null })
    const alreadyHidden = await withSecondAccess(async (access) => {
      await hidePost(message)
      return access
    }, hide)
    expectFeedback(alreadyHidden, path, "saved")
    expect(await postRow(message.id)).toMatchObject({ hidden_by_id: null })

    const given = { classroom_id: classroom.id, author_id: student.user.id, kind: "message", body: "Encore visible" }
    const visible = await create("study_room_posts", given)
    const asStudent = new Actor({ userId: teacher.user.id, role: "student", teamRole: null })
    const mute = () => teacher.patch(`${path}/${visible.public_id}/suspension`)
    expect((await withSecondAccess((access) => accessWith(access, { actor: asStudent }), mute)).status).toBe(403)
    expect(await allMutes()).toEqual([])
    const report = () => peer.post(`${path}/${visible.public_id}/signalement`)
    const vanished = await withSecondAccess(async (access) => {
      await hidePost(visible)
      return access
    }, report)
    expect(vanished.status).toBe(404)
    expect(await allReports()).toEqual([])
  })

  test("pendant une composition, seule une annonce du professeur passe", async () => {
    const { teacher, classroom, recre: path } = await activity()
    await create("study_room_sessions", {
      classroom_id: classroom.id,
      organizer_id: teacher.user.id,
      starts_at: new Date(`${inMinutes(-5)}Z`),
      ends_at: new Date(`${inMinutes(55)}Z`),
    })
    await say(teacher, path, "Plus que cinq minutes", { post_kind: "announcement" })
    expect(await allPosts()).toMatchObject([{ kind: "announcement" }])
  })

  test("le mode annonce est au professeur seul ; quatre messages se lisent tous, dans l'ordre", async () => {
    const { student, teacher, classroom, recre: path } = await activity()
    for (const index of [0, 1, 2, 3])
      await create("study_room_posts", {
        classroom_id: classroom.id,
        author_id: student.user.id,
        kind: "message",
        body: `Message ${index}`,
      })
    const { messages } = await recre(student, path)
    expect(messages.map(({ body }) => body)).toEqual(["Message 0", "Message 1", "Message 2", "Message 3"])
    expect(await recre(student, `${path}?mode=announcement`)).toMatchObject({ canAnnounce: false, announcing: false })
    expect(await recre(teacher, `${path}?mode=announcement`)).toMatchObject({ canAnnounce: true, announcing: true })
  })
})
