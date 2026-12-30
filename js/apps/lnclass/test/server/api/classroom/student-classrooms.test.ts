import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { StudentClassroomModel } from "#contracts/classroom/student-classrooms.ts"
import studentClassrooms from "#server/api/classroom/student-classrooms.routes.ts"
import { gap, queriesOf, recordMedal, session, update } from "../../../assessment/queries/support.ts"
import { createClassroom, createCourse, createEssential, createSeries, exerciseOf } from "../../../catalog/queries/support.ts"
import { ago, assign, createMaterial, day } from "../../../classroom/queries/reads-support.ts"
import { teacher } from "../../../communication/queries/support.ts"
import { type Client, clientFor, events, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { ayaInClass, studentOfArchivedClass } from "./student-support.ts"

withDatabase()
testApp(studentClassrooms)

const PATH = "/api/students/classroom"
const read = async (client: Client) => (await client.get<StudentClassroomModel>(PATH)).json

describe("GET /students/classroom", () => {
  it(
    "les droits : sans classe, l'élève est renvoyé à l'accueil",
    inRollback(async () => {
      await expectRights(`GET ${PATH}`, { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })
      for (const user of [await create("users", { role: "student" }), await studentOfArchivedClass()])
        expect((await (await clientFor(user)).get(PATH)).json).toEqual({ redirect: "/students" })
    }),
  )

  it(
    "la classe et l'établissement ; aucun camarade, aucun enseignant, ni code ni lien de la classe",
    inRollback(async () => {
      const { client, school, classroom, aya, pupil } = await ayaInClass()
      await update("classrooms", classroom.id, { series_id: (await createSeries("D")).id })
      await pupil({ first_name: "Koffi", last_name: "Yapo" })
      await teacher({ school, classrooms: [classroom], last_name: "Diabaté" })
      const { json, text, headers } = await client.get<StudentClassroomModel>(PATH)
      expect(json).toEqual({
        classroomName: "Tle D 1",
        levelName: "Tle",
        seriesName: "D",
        schoolName: "Lycée Classique",
        schoolYear: "2026-2027",
        school: {
          url: `http://localhost/ecole/${school.public_id}`,
          qr: { size: expect.any(Number), path: expect.stringMatching(/^M/) },
        },
        teacherSignupUrl: null,
        assignedSheets: [],
        pendingGaps: [],
        courses: [],
        treatedExercises: [],
      })
      expect(text).not.toMatch(/Koffi|Yapo|Diabaté/)
      expect(text).not.toContain(aya.public_id)
      for (const secret of [classroom.link_token, classroom.join_code]) if (secret) expect(text).not.toContain(secret)
      expect(headers.get("Cache-Control")).toMatch(/private|no-store/)
      expect(headers.get("Cache-Control")).not.toMatch(/public/)
    }),
  )

  it(
    "sans enseignant dans cette classe, même s'il y en a dans l'établissement : le lien pour l'inviter",
    inRollback(async () => {
      const { client, school } = await ayaInClass()
      await teacher({ school, classrooms: [await createClassroom({ school_id: school.id })] })
      expect(await read(client)).toMatchObject({ seriesName: null, teacherSignupUrl: "http://localhost/teacher-signup" })
    }),
  )

  it(
    "CA-13, CA-14 : une feuille par envoi, la plus récente en haut ; « devoirs » dès 3 exercices ; rendue une fois tout rendu",
    inRollback(async () => {
      const { client, classroom, exercise, completed } = await ayaInClass()
      const send = async (count: number, assigned_at: Date, batch_public_id: string) => {
        const rows = []
        for (let index = 0; index < count; index += 1) {
          const row = await exercise(`${batch_public_id} ${index}`)
          rows.push({ row, assignment: await assign(classroom, row, { assigned_at, batch_public_id }) })
        }
        return rows
      }
      const three = await send(3, ago(0, 2), "BATCHTHREEXXXX")
      const two = await send(2, ago(0, 1), "BATCHTWOXXXXXX")
      for (const { row, assignment } of [...two, ...three.slice(0, 1)]) {
        await completed(row, 90, { classroom_assignment_id: assignment.id })
      }
      const sheet = { number: 1, dueOn: null, assignedOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) }
      expect((await read(client)).assignedSheets).toEqual([
        { ...sheet, domId: "devoir-batchtwoxxxxxx", kind: "interros", notion: "La méiose", rendered: true },
        { ...sheet, domId: "devoir-batchthreexxxx", kind: "devoirs", notion: "La méiose", rendered: false },
      ])
    }),
  )

  it(
    "l'échéance d'une feuille ; celles d'une autre classe ne se lisent jamais",
    inRollback(async () => {
      const { client, level, assigned, exercise } = await ayaInClass()
      await assigned("Pour demain", { due_on: day(2), assigned_at: ago(1) })
      const other = await createClassroom({ level_id: level.id, name: "Tle D 2" })
      await assign(other, await exercise("Secret"), { batch_public_id: "BATCHOTHERXXXX" })
      const { assignedSheets } = await read(client)
      expect(assignedSheets.map(({ dueOn }) => dueOn)).toEqual([day(2)])
    }),
  )

  it(
    "CA-4 : les cours des exercices assignés, le plus récent d'abord, avec leur compte",
    inRollback(async () => {
      const { client, classroom, level, course, assigned } = await ayaInClass()
      const functions = await createCourse({ name: "Fonctions", material: await createMaterial("Mathématiques"), level })
      await createCourse({ name: "Sans exercice", level })
      await assigned("Méiose", { assigned_at: ago(0, 2) })
      await assign(classroom, await exerciseOf(await createEssential(functions)), { assigned_at: ago(0, 1) })
      expect((await read(client)).courses).toEqual([
        { slug: functions.slug, name: "Fonctions", materialName: "Mathématiques", materialSlug: "mathematiques", assignedCount: 1 },
        { slug: course.slug, name: "Génétique", materialName: "SVT", materialSlug: "svt", assignedCount: 1 },
      ])
    }),
  )

  it(
    "CA-E3 : une notion à revoir et l'exercice proposé ; une notion comprise n'y est plus",
    inRollback(async () => {
      const { client, aya, course, essential, exercise, completed } = await ayaInClass()
      const failed = await exercise("Raté")
      const row = await gap(aya.id, essential.id, { source_session_id: (await completed(failed, 40)).id })
      expect((await read(client)).pendingGaps).toEqual([
        { essentialName: "La méiose", essentialSlug: essential.slug, courseSlug: course.slug, exercisePublicId: failed.public_id },
      ])
      await update("knowledge_gaps", row.id, { status: "remediated", resolved_at: new Date() })
      expect((await read(client)).pendingGaps).toEqual([])
    }),
  )

  it(
    "CA-6 : un exercice traité, une ligne : le meilleur score, sa médaille, la dernière copie ; une copie vide n'a pas de médaille",
    inRollback(async () => {
      const { client, pupil, exercise, completed } = await ayaInClass()
      const redone = await exercise("Refait")
      await recordMedal(await completed(redone, 40, { completed_at: ago(0, 3) }))
      const last = await recordMedal(await completed(redone, 80, { completed_at: ago(0, 1) }))
      await completed(await exercise("Vide"), 0, { blank: true, completed_at: ago(0, 5) })
      const koffi = await pupil()
      await session(koffi.id, (await exercise("Autre élève")).id, { status: "completed", score_percent: 100 })
      const { treatedExercises } = await read(client)
      expect(treatedExercises[0]).toEqual({
        lastSessionPublicId: last.public_id,
        title: "Refait",
        materialName: "SVT",
        materialSlug: "svt",
        exerciseType: "fixation",
        bestScorePercent: 80,
        medal: "gold",
      })
      expect(treatedExercises.slice(1).map(({ title, medal }) => [title, medal])).toEqual([["Vide", null]])
    }),
  )

  type World = Awaited<ReturnType<typeof ayaInClass>>
  const fills: [title: string, given: (world: World) => Promise<unknown>, seen: number][] = [
    ["rien : noté une fois par jour", async () => undefined, 1],
    ["un devoir : rien de noté", ({ assigned }) => assigned("Devoir"), 0],
    ["une notion à revoir : rien de noté", ({ aya, essential }) => gap(aya.id, essential.id), 0],
    ["un exercice traité : rien de noté", async ({ exercise, completed }) => completed(await exercise("Traité"), 80), 0],
  ]
  it.each(fills)("« Entraîne-toi seul » — %s", (_, given, seen) =>
    inRollback(async () => {
      const world = await ayaInClass()
      await given(world)
      await read(world.client)
      await read(world.client)
      const rows = await events("empty_state_seen")
      expect(rows.map(({ user_id, properties }) => [user_id, properties])).toEqual(
        seen === 0 ? [] : [[world.aya.id, expect.objectContaining({ screen: "student_classroom" })]],
      )
    })(),
  )

  it(
    "ADR-0067 : autant de requêtes avec et sans enseignant",
    inRollback(async () => {
      const { client, school, classroom, assigned } = await ayaInClass()
      await assigned("Méiose")
      const count = async () => (await queriesOf(() => read(client))).statements.length
      await count()
      const without = await count()
      await teacher({ school, classrooms: [classroom] })
      expect(await count()).toBe(without)
    }),
  )
})
