import { create } from "@lnclass/db/testing"
import { describe, expect } from "vitest"
import type { StudyRoomLessonTargetsModel } from "#contracts/classroom/study-room-lesson-targets.ts"
import type { NewStudyRoomSessionModel, StudyRoomSessionsModel } from "#contracts/classroom/study-room-sessions.ts"
import {
  type CourseRow,
  createClassroom,
  createCourse,
  createEssential,
  createExercise,
  createLevel,
  createSeries,
  createSubject,
  exerciseOf,
  joinClassroom,
} from "../../../catalog/queries/support.ts"
import { type Client, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { activityRoutes, allSessions, customSession, guestOf, last, publish, sessionsOf, withQueue } from "./study-room-activity-support.ts"
import { HOME, pilotClassroom, sessionEnding, studentIn, teacherIn, test, travelTo } from "./study-rooms-support.ts"

withDatabase()
testApp(activityRoutes)
withQueue()

const newSession = (client: Client, kind: string, room: { public_id: string }, query: Record<string, string> = {}) =>
  client.get<NewStudyRoomSessionModel>(`${sessionsOf(kind, room)}/nouvelle?${new URLSearchParams(query)}`)
const targets = (client: Client, course: CourseRow, sheet: string) =>
  client.get<StudyRoomLessonTargetsModel>(`${HOME}/depuis-lecon/${course.slug}/${sheet}`)
const lesson = (course: CourseRow, sheet: string, exercise?: { public_id: string }) => ({
  course_slug: course.slug,
  sheet,
  ...(exercise && { exercise_public_id: exercise.public_id }),
})
const slugsOf = (model: NewStudyRoomSessionModel) => (model.step === "course" ? model.courses.map(({ slug }) => slug) : [])
const sheetsOf = (model: NewStudyRoomSessionModel) => (model.step === "sheet" ? model.sheets.map(({ domId }) => domId) : null)
const exercisesOf = (model: NewStudyRoomSessionModel) =>
  model.step === "form" ? model.source?.exercises.map(({ publicId }) => publicId) : null

async function pilotLesson() {
  const [level, series] = [await createLevel(), await createSeries()]
  const course = await createCourse({ level, series })
  const classroom = await pilotClassroom({ level_id: level.id, series_id: series.id })
  const student = await studentIn(classroom)
  const notion = await createEssential(course)
  const exercise = await exerciseOf(notion)
  const room = await create("private_study_rooms", { owner_id: student.user.id, name: "Salle du soir" })
  const stranger = await studentIn(await pilotClassroom({ level_id: level.id, series_id: series.id }))
  const foreignRoom = await create("private_study_rooms", { owner_id: stranger.user.id, name: "Salle des autres" })
  return { level, series, course, classroom, student, notion, exercise, sheet: `notion-${notion.slug}`, room, foreignRoom }
}

/** Un cas sans question écrite : le sujet vient de la leçon. */
const fromLesson = (given: Record<string, string>) => ({ ...customSession(), questions: [], ...given })

describe("programmer depuis une leçon", () => {
  test("dans la classe : le cours, la fiche, puis ses exercices", async () => {
    const { course, classroom, student, exercise, sheet } = await pilotLesson()
    expect((await newSession(student, "classe", classroom)).json).toMatchObject({ step: "form", canPickLesson: true })
    expect(slugsOf((await newSession(student, "classe", classroom, { from: "lesson" })).json)).toContain(course.slug)
    expect(sheetsOf((await newSession(student, "classe", classroom, { course_slug: course.slug })).json)).toEqual([sheet])
    const { json } = await newSession(student, "classe", classroom, lesson(course, sheet))
    expect(exercisesOf(json)).toEqual([exercise.public_id])
    expect(json).toMatchObject({ canPickLesson: false, source: { courseSlug: course.slug, sheet } })
  })

  test("dans sa salle privée, l'élève programme un exercice de la leçon", async () => {
    const { course, student, exercise, sheet, room } = await pilotLesson()
    expect(slugsOf((await newSession(student, "privees", room, { from: "lesson" })).json)).toContain(course.slug)
    expect(exercisesOf((await newSession(student, "privees", room, lesson(course, sheet))).json)).toEqual([exercise.public_id])
    const session = await publish(student, sessionsOf("privees", room), fromLesson(lesson(course, sheet, exercise)))
    expect(session).toMatchObject({ private_study_room_id: room.id, course_id: course.id, sheet_key: sheet })
    expect(session.exercise_public_ids).toEqual([exercise.public_id])
  })

  test("interros et devoirs se publient ; un exercice d'une autre feuille est introuvable", async () => {
    const { course, classroom, student, exercise, sheet } = await pilotLesson()
    const subject = await createSubject(course, "Sujet", "Notions")
    const devoir = await createExercise({ course_id: course.id }, { subject_id: subject.id })
    const path = sessionsOf("classe", classroom)
    for (const [key, own, other] of [
      [sheet, exercise, devoir],
      [`sujet-${subject.position}`, devoir, exercise],
    ] as const) {
      expect((await targets(student, course, key)).json).toMatchObject({ classrooms: [{ name: classroom.name }] })
      expect((await publish(student, path, fromLesson(lesson(course, key, own)))).exercise_public_ids).toEqual([own.public_id])
      const count = (await allSessions()).length
      expect((await student.post(path, fromLesson(lesson(course, key, other)))).status).toBe(404)
      expect(await allSessions()).toHaveLength(count)
    }
  })

  test("un élève de deux classes ne choisit qu'un cours du niveau et de la série d'une même classe", async () => {
    const [level1, level2, series1, series2] = [await createLevel(), await createLevel(), await createSeries(), await createSeries()]
    const student = await studentIn(await pilotClassroom({ level_id: level1.id, series_id: series1.id }))
    await joinClassroom(await pilotClassroom({ level_id: level2.id, series_id: series2.id }), student.user)
    const room = await create("private_study_rooms", { owner_id: student.user.id, name: "Deux classes" })
    const crossed = await createCourse({ level: level1, series: series2 })
    const normal = await createCourse({ level: level1, series: series1 })
    expect((await newSession(student, "privees", room, { course_slug: normal.slug })).status).toBe(200)
    expect((await newSession(student, "privees", room, { course_slug: crossed.slug })).status).toBe(404)
  })

  test("la salle privée d'un autre refuse le formulaire et la publication", async () => {
    const { course, student, sheet, foreignRoom } = await pilotLesson()
    expect((await newSession(student, "privees", foreignRoom, { from: "lesson" })).status).toBe(404)
    expect((await student.post(sessionsOf("privees", foreignRoom), fromLesson(lesson(course, sheet)))).status).toBe(404)
    expect(await allSessions()).toEqual([])
  })

  test("une leçon hors du niveau de l'élève est introuvable dans sa salle privée", async () => {
    const { student, room } = await pilotLesson()
    const other = await createCourse({ level: await createLevel() })
    expect((await newSession(student, "privees", room, { course_slug: other.slug })).status).toBe(404)
  })

  test("un enseignant choisit dans sa matière ; les devoirs sont listés, un cours sans fiche s'ouvre vide", async () => {
    const { level, series, course, classroom } = await pilotLesson()
    const teacher = await teacherIn(classroom)
    const material = { id: course.material_id }
    const membership = { teacher_id: teacher.user.id, school_id: classroom.school_id }
    await create("teacher_school_materials", { ...membership, material_id: material.id })
    const subject = await createSubject(course, "Sujet", "Notions")
    await createExercise({ course_id: course.id }, { subject_id: subject.id })
    const empty = await createCourse({ level, series, material })
    const foreign = await createCourse({ level, series })

    const listed = slugsOf((await newSession(teacher, "classe", classroom, { from: "lesson" })).json)
    expect(listed.sort()).toEqual([course.slug, empty.slug].sort())
    const { json } = await newSession(teacher, "classe", classroom, { course_slug: course.slug })
    expect(json).toMatchObject({ sheets: [{ kind: "interros" }, { kind: "devoirs", domId: `sujet-${subject.position}` }] })
    expect(sheetsOf((await newSession(teacher, "classe", classroom, { course_slug: empty.slug })).json)).toEqual([])
    expect((await newSession(teacher, "classe", classroom, { course_slug: foreign.slug })).status).toBe(404)
  })

  test("sans classe pilote, la salle privée n'offre aucune leçon", async () => {
    const { level, series } = await pilotLesson()
    const loner = await studentIn(await createClassroom({ level_id: level.id, series_id: series.id }))
    const room = await create("private_study_rooms", { owner_id: loner.user.id, name: "Sans classe pilote" })
    expect((await newSession(loner, "privees", room)).json).toMatchObject({ step: "form", canPickLesson: false })
    expect((await newSession(loner, "privees", room, { from: "lesson" })).status).toBe(404)
  })

  test("un invité sans compte ne programme pas depuis une leçon", async () => {
    const { course, student, exercise, sheet, room } = await pilotLesson()
    const guest = await guestOf(student, room)
    expect((await newSession(guest, "invite", room)).json).toMatchObject({ canPickLesson: false })
    expect((await newSession(guest, "invite", room, { from: "lesson" })).status).toBe(404)
    expect((await newSession(guest, "invite", room, lesson(course, sheet))).status).toBe(404)
    expect((await guest.post(sessionsOf("invite", room), fromLesson(lesson(course, sheet, exercise)))).status).toBe(404)
    expect(await allSessions()).toEqual([])
  })

  test("un cours non publié ou d'une autre série est introuvable dans une salle privée", async () => {
    const { level, course, student, room } = await pilotLesson()
    const material = { id: course.material_id }
    for (const refused of [
      await createCourse({ level, material, status: "draft" }),
      await createCourse({ level, material, series: await createSeries() }),
    ]) {
      const notion = await createEssential(refused)
      const exercise = await exerciseOf(notion)
      const chosen = lesson(refused, `notion-${notion.slug}`, exercise)
      expect((await newSession(student, "privees", room, { course_slug: refused.slug })).status).toBe(404)
      expect((await newSession(student, "privees", room, lesson(refused, chosen.sheet))).status).toBe(404)
      expect((await student.post(sessionsOf("privees", room), fromLesson(chosen))).status).toBe(404)
    }
    expect(await allSessions()).toEqual([])
  })
})

describe("les salles qui reçoivent une feuille", () => {
  test("la classe pilote et les salles privées de l'élève, jamais celles des autres", async () => {
    const { course, classroom, student, sheet, room } = await pilotLesson()
    const { json, headers } = await targets(student, course, sheet)
    expect(headers.get("Cache-Control")).toBe("no-store")
    expect(json).toEqual({
      courseSlug: course.slug,
      sheet,
      classrooms: [{ publicId: classroom.public_id, name: classroom.name }],
      privateRooms: [{ publicId: room.public_id, name: "Salle du soir" }],
    })
  })

  test("une feuille inconnue n'a aucune salle ; une leçon hors du niveau est introuvable", async () => {
    const { course, student, sheet } = await pilotLesson()
    expect((await targets(student, course, "notion-inconnue")).json).toMatchObject({ classrooms: [], privateRooms: [] })
    expect((await targets(student, await createCourse({ level: await createLevel() }), sheet)).status).toBe(404)
  })

  test("réservé à l'élève et à l'enseignant", async () => {
    const { course, sheet } = await pilotLesson()
    const expected = { visitor: 401, student: 404, teacher: 404, school_admin: 403, team: 403 }
    await expectRights(`GET ${HOME}/depuis-lecon/${course.slug}/${sheet}`, expected)
  })
})

describe("la liste des séances", () => {
  const HOUR = 3_600_000
  test("en cours, à venir et terminées dans l'année ; une séance échue est close à la lecture", async () => {
    const { classroom, student } = await pilotLesson()
    const now = new Date("2026-12-07T20:00:00Z")
    travelTo(now)
    const teacher = await teacherIn(classroom)
    const ending = (hours: number, title: string) =>
      sessionEnding(new Date(now.getTime() + hours * HOUR), { classroom_id: classroom.id, organizer_id: teacher.user.id, title })
    await ending(0.25, "En cours")
    const joined = await ending(48, "Inscrite")
    await ending(24, "Proche")
    await ending(-1, "Hier")
    await ending(-24 * 200, "Année passée")
    await student.post(`${sessionsOf("classe", classroom)}/${joined.public_id}/participation`)

    const { json } = await student.get<StudyRoomSessionsModel>(sessionsOf("classe", classroom))
    expect(json).toMatchObject({
      now: now.toISOString(),
      running: [{ title: "En cours" }],
      upcoming: [
        { title: "Proche", state: "open" },
        { title: "Inscrite", state: "enrolled" },
      ],
      finished: [{ title: "Hier", state: "none" }],
    })
    const closed = (await allSessions()).filter(({ closed_at }) => closed_at !== null).map(({ title }) => title)
    expect(closed).toEqual(["Hier", "Année passée"])
    const seen = await teacher.get<StudyRoomSessionsModel>(sessionsOf("classe", classroom))
    expect(seen.json.upcoming.map(({ state }) => state)).toEqual(["none", "none"])
    expect(last(seen.json.running)).toEqual(last(json.running))
  })
})
