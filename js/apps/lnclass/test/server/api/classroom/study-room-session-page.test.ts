import { db, jsonb } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { describe, expect } from "vitest"
import type { StudyRoomSessionModel } from "#contracts/classroom/study-room-sessions.ts"
import studyRoomCopies from "#server/api/classroom/study-room-copies.routes.ts"
import { type Client, clientFor, events, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { activity, activityRoutes, allReports, recreOf, sessionsOf, withQueue } from "./study-room-activity-support.ts"
import { test, travelTo } from "./study-rooms-support.ts"

withDatabase()
testApp([...activityRoutes, studyRoomCopies])
withQueue()

const MINUTE = 60_000
const STARTS = new Date("2026-12-07T20:00:00Z")
const at = (minutes: number): Date => new Date(STARTS.getTime() + minutes * MINUTE)

/** Une séance de trente minutes à 20 h ; l'élève y participe. */
async function evening() {
  travelTo(at(-10))
  const room = await activity()
  const session = await create("study_room_sessions", {
    classroom_id: room.classroom.id,
    organizer_id: room.teacher.user.id,
    title: "Révision du soir",
    starts_at: STARTS,
    ends_at: at(30),
    custom_questions: jsonb([{ type: "written", prompt: "Explique la photosynthèse", details: "En trois lignes" }]),
  })
  const enroll = ({ user }: { user: { id: number } }) =>
    create("study_room_participations", { study_room_session_id: session.id, student_id: user.id })
  await enroll(room.student)
  const path = `${room.seances}/${session.public_id}`
  const read = async (client: Client) => (await client.get<StudyRoomSessionModel>(path)).json
  const write = (client: Client, answer: string) => client.patch(`${path}/copie`, { revision: 1, answers: { q1: answer } })
  return { ...room, session, enroll, path, read, write }
}

describe("l'écran d'une séance", () => {
  test("attente, composition, puis la version retenue de l'élève seul", async () => {
    const { student, teacher, read, write } = await evening()
    travelTo(at(-1.5))
    expect(await read(student)).toMatchObject({ state: "waiting", untilStart: 90, participation: "joined", compose: null, retained: null })

    travelTo(at(1))
    expect(await read(student)).toMatchObject({ state: "running", compose: { kind: "compose" }, resultsOpen: false })
    expect((await write(student, "ma version")).status).toBe(200)
    expect(await read(student)).toMatchObject({ compose: { kind: "resume" } })

    travelTo(at(31))
    const retained = await read(student)
    expect(retained).toMatchObject({ state: "closed", compose: null, resultsOpen: true })
    expect(retained.retained?.copy).toEqual({
      questions: [{ key: "q1", prompt: "Explique la photosynthèse", options: [], choices: [], blankOptions: [] }],
      answers: { q1: "ma version" },
    })
    expect(await read(teacher)).toMatchObject({ retained: null, resultsOpen: true })
  })

  test("une arrivée après le début voit le temps qui reste", async () => {
    const { peer, path, read } = await evening()
    travelTo(at(12))
    await peer.post(`${path}/participation`)
    expect(await read(peer)).toMatchObject({ compose: { kind: "late", remaining: 18 * 60 } })
  })

  test("lire une séance échue la clôt ; sans copie, elle le dit et ne montre pas celle d'un camarade", async () => {
    const { student, peer, session, enroll, read, write } = await evening()
    await enroll(peer)
    travelTo(at(1))
    await write(peer, "copie du camarade")
    travelTo(at(31))
    const model = await read(student)
    expect(model.retained).toMatchObject({ copy: null })
    expect(JSON.stringify(model)).not.toContain("copie du camarade")
    const closed = await db().selectFrom("study_room_sessions").select("closed_at").where("id", "=", session.id).executeTakeFirst()
    expect(closed?.closed_at).not.toBeNull()
  })

  test("pas de résultats sans sujet ouvert, ni pour un élève retiré", async () => {
    const { student, teacher, session, path, read, write } = await evening()
    travelTo(at(31))
    expect((await read(teacher)).resultsOpen).toBe(false)

    travelTo(at(1))
    await db().updateTable("study_room_sessions").set({ closed_at: null }).where("id", "=", session.id).execute()
    await write(student, "ma version")
    await teacher.delete(`${path}/participants/${student.user.public_id}`)
    travelTo(at(31))
    expect(await read(student)).toMatchObject({ participation: "removed", resultsOpen: false, retained: null })
    expect(await read(teacher)).toMatchObject({ resultsOpen: true, retentionOver: false })
  })
})

test("passé l'année scolaire, une séance ne garde ni résultats ni version retenue", async () => {
  const { student, room } = await activity()
  const session = await create("study_room_sessions", {
    private_study_room_id: room.id,
    organizer_id: student.user.id,
    starts_at: STARTS,
    ends_at: at(30),
    custom_questions: jsonb([{ type: "written", prompt: "Explique", details: "" }]),
  })
  await create("study_room_participations", { study_room_session_id: session.id, student_id: student.user.id })
  travelTo(new Date("2027-12-07T20:00:00Z"))
  const { json } = await (await clientFor(student.user)).get(`${sessionsOf("privees", room)}/${session.public_id}`)
  expect(json).toMatchObject({ state: "closed", participation: "joined", retentionOver: true, resultsOpen: false, retained: null })
})

describe("le fait d'usage d'un signalement", () => {
  const facts = async () =>
    (await events("study_room_reported")).map(({ user_id, classroom_id, properties }) => ({ user_id, classroom_id, properties }))
  const written = (scope: object, authorId: number) =>
    create("study_room_posts", { ...scope, author_id: authorId, kind: "message", body: "Un gros mot" })

  test("dans une classe : une fois par message et auteur, sans le texte", async () => {
    const { student, peer, classroom, recre } = await activity()
    const post = await written({ classroom_id: classroom.id }, student.user.id)
    for (const _ of [1, 2]) await peer.post(`${recre}/${post.public_id}/signalement`)
    expect(await facts()).toMatchObject([{ user_id: peer.user.id, classroom_id: classroom.id, properties: { kind: "classroom" } }])
    expect(JSON.stringify(await facts())).not.toContain("gros mot")
  })

  test("dans une salle privée, sans classe", async () => {
    const { student, peer, room } = await activity()
    const post = await written({ private_study_room_id: room.id }, peer.user.id)
    await student.post(`${recreOf("privees", room)}/${post.public_id}/signalement`)
    expect(await facts()).toMatchObject([{ user_id: student.user.id, classroom_id: null, properties: { kind: "private" } }])
  })

  test("un message masqué, une salle étrangère ou un visiteur n'écrivent rien", async () => {
    const { student, peer, room, classroom, recre } = await activity()
    const hidden = await written({ classroom_id: classroom.id, hidden_at: new Date() }, student.user.id)
    const inside = await written({ private_study_room_id: room.id }, student.user.id)
    expect((await peer.post(`${recre}/${hidden.public_id}/signalement`)).status).toBe(404)
    expect((await peer.post(`${recreOf("privees", room)}/${inside.public_id}/signalement`)).status).toBe(404)
    expect((await visitor().post(`${recre}/${hidden.public_id}/signalement`)).status).toBe(401)
    expect([await facts(), await allReports()]).toEqual([[], []])
  })
})
