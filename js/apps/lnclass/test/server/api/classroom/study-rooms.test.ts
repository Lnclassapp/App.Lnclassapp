import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { ClassroomStudyRoomModel, StudyRoomsModel } from "#contracts/classroom/study-rooms.ts"
import studyRooms from "#server/api/classroom/study-rooms.routes.ts"
import { createClassroom, createLevel, daysAgo, joinClassroom, lastSchoolYear } from "../../../catalog/queries/support.ts"
import { expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { HOME, pilotClassroom, privateRoom, studentIn, teacherIn, test } from "./study-rooms-support.ts"

withDatabase()
testApp(studyRooms)

const HOUR = 3_600_000
const namesOf = ({ classrooms, privateRooms }: StudyRoomsModel) => [classrooms, privateRooms].map((rooms) => rooms.map(({ name }) => name))

describe("l'accueil des Révisions", () => {
  // Un élève ou un enseignant sans salle reçoit 404, pas 403.
  it.each([HOME, `${HOME}/classe/inconnue`] as const)("%s : visiteur vers la connexion, équipe et direction refusées", (path) =>
    inRollback(() =>
      expectRights(`GET ${path as `/${string}`}`, { visitor: 401, student: 404, teacher: 404, school_admin: 403, team: 403 }),
    )(),
  )

  test("la classe du pilote ouvre la salle, sans cache ni moteur de recherche", async () => {
    const classroom = await pilotClassroom({ name: "Tle D 1" })
    const { status, json, headers } = await (await studentIn(classroom)).get<StudyRoomsModel>(HOME)
    expect([status, json]).toEqual([
      200,
      { classrooms: [{ publicId: classroom.public_id, name: "Tle D 1", preview: null }], privateRooms: [] },
    ])
    expect([headers.get("Cache-Control"), headers.get("X-Robots-Tag")]).toEqual(["no-store", "noindex, nofollow"])
  })

  test("une autre classe du niveau attend son propre pilote ou celui du niveau", async () => {
    const level = await createLevel()
    await pilotClassroom({ level_id: level.id })
    const student = await studentIn(await createClassroom({ level_id: level.id }))
    expect((await student.get(HOME)).status).toBe(404)
    await db().updateTable("levels").set({ study_room_pilot: true }).where("id", "=", level.id).execute()
    expect((await student.get(HOME)).status).toBe(200)
  })

  test("quitter la classe ferme la salle", async () => {
    const student = await studentIn(await pilotClassroom())
    await db().updateTable("classroom_students").set({ left_at: new Date() }).where("student_id", "=", student.user.id).execute()
    expect((await student.get(HOME)).status).toBe(404)
  })

  test("un enseignant n'ouvre que ses classes de l'établissement courant", async () => {
    const eligible = await pilotClassroom({ name: "3ème 1" })
    await pilotClassroom({ school_id: eligible.school_id, name: "3ème 2" })
    const teacher = await teacherIn(eligible)
    expect(namesOf((await teacher.get<StudyRoomsModel>(HOME)).json)).toEqual([["3ème 1"], []])
    await db().deleteFrom("teacher_classrooms").where("teacher_id", "=", teacher.user.id).execute()
    expect((await teacher.get(HOME)).status).toBe(404)
  })

  test("une classe archivée ou d'une ancienne année n'ouvre rien", async () => {
    for (const given of [{ school_year: lastSchoolYear }, { status: "archived" }])
      expect((await (await studentIn(await pilotClassroom(given))).get(HOME)).status, JSON.stringify(given)).toBe(404)
  })

  test("salles par nom, avec le dernier message visible coupé à 60 caractères, sinon la prochaine séance", async () => {
    const { classroom, owner, room } = await privateRoom()
    await create("private_study_rooms", { owner_id: owner.user.id, name: "Anglais" })
    const author = await create("users", { first_name: "Bintou Fatou", last_name: "Diallo" })
    const post = { classroom_id: classroom.id, author_id: author.id, kind: "message" }
    const shown = await create("study_room_posts", { ...post, body: `Salut,\n  c'est <b>${"a".repeat(80)}` })
    await create("study_room_posts", { ...post, body: "Masqué", hidden_at: new Date(), hidden_by_id: owner.user.id })
    const startsAt = new Date(Date.now() + HOUR)
    await create("study_room_sessions", {
      private_study_room_id: room.id,
      organizer_id: owner.user.id,
      title: "Fractions",
      starts_at: startsAt,
      ends_at: new Date(startsAt.getTime() + HOUR),
    })

    const { json, text } = await owner.get<StudyRoomsModel>(HOME)
    expect(namesOf(json)[1]).toEqual(["Anglais", "Révision en groupe"])
    expect(json.classrooms[0]?.preview).toEqual({
      type: "post",
      author: "Bintou",
      excerpt: `Salut, c'est <b>${"a".repeat(41)}...`,
      at: shown.created_at.toISOString(),
    })
    expect(json.privateRooms.map(({ preview }) => preview)).toEqual([
      null,
      { type: "session", title: "Fractions", at: startsAt.toISOString() },
    ])
    expect(text).not.toContain("a".repeat(60))
  })
})

describe("la salle d'une classe", () => {
  test("ouverte à ses élèves et à ses enseignants seulement", async () => {
    const classroom = await pilotClassroom()
    const path = `${HOME}/classe/${classroom.public_id}`
    const clients = {
      élève: await studentIn(classroom),
      ailleurs: await studentIn(await pilotClassroom()),
      enseignant: await teacherIn(classroom),
    }
    const statuses = Object.fromEntries(
      await Promise.all(Object.entries(clients).map(async ([who, client]) => [who, (await client.get(path)).status])),
    )
    expect(statuses).toEqual({ élève: 200, ailleurs: 404, enseignant: 200 })
  })

  test("la prochaine séance, le nombre de séances non terminées et de messages visibles", async () => {
    const classroom = await pilotClassroom({ name: "Tle D 1" })
    const student = await studentIn(classroom)
    const organizer = await teacherIn(classroom)
    const session = (title: string, start: number) =>
      create("study_room_sessions", {
        classroom_id: classroom.id,
        organizer_id: organizer.user.id,
        title,
        starts_at: new Date(Date.now() + start * HOUR),
        ends_at: new Date(Date.now() + (start + 1) * HOUR),
      })
    await session("Demain", 24)
    const running = await session("En cours", -0.5)
    await session("Finie", -3)
    const post = { classroom_id: classroom.id, author_id: organizer.user.id }
    await create("study_room_posts", { ...post, kind: "announcement" })
    await create("study_room_posts", { ...post, kind: "message" })
    await create("study_room_posts", { ...post, kind: "message", hidden_at: new Date(), hidden_by_id: organizer.user.id })

    expect((await student.get<ClassroomStudyRoomModel>(`${HOME}/classe/${classroom.public_id}`)).json).toEqual({
      publicId: classroom.public_id,
      name: "Tle D 1",
      next: { publicId: running.public_id, title: "En cours", startsAt: running.starts_at.toISOString() },
      sessionsCount: 2,
      postsCount: 2,
    })
  })

  test("une ancienne classe n'ouvre plus sa salle", async () => {
    const classroom = await pilotClassroom()
    const student = await studentIn()
    await joinClassroom(classroom, student.user, { left_at: daysAgo(1) })
    expect((await student.get(`${HOME}/classe/${classroom.public_id}`)).status).toBe(404)
  })
})
