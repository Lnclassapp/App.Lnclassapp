import { createHash } from "node:crypto"
import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { describe, expect } from "vitest"
import type { StudentFileModel } from "#contracts/classroom/classroom-students.ts"
import routes from "#server/api/classroom/classroom-students.routes.ts"
import { attempt, done, join, leave, recordMedal, student, update } from "../../../assessment/queries/support.ts"
import { ago, assign, databaseAt, day, teacherOf, test } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, events, expectRights, signInAs, testApp } from "../../../support/index.ts"
import { teaching } from "./assigning-support.ts"

databaseAt("2026-10-12T10:00:00Z")
testApp(routes)

type Pupil = { id: number; public_id: string }
type Classroom = { id: number; public_id: string }
const pathOf = (classroom: Pick<Classroom, "public_id">, pupil: Pick<Pupil, "public_id">) =>
  `/api/classrooms/${classroom.public_id}/students/${pupil.public_id}` as const
const read = async (client: Client, classroom: Classroom, pupil: Pupil, query = "") => {
  const { status, json, text } = await client.get<StudentFileModel>(`${pathOf(classroom, pupil)}${query}`)
  expect(status).toBe(200)
  return { ...json, text }
}
const membership = ({ id }: Pupil) =>
  db().selectFrom("classroom_students").selectAll().where("student_id", "=", id).executeTakeFirstOrThrow()

async function world() {
  const base = await teaching("3e 2")
  const koffi = await student(base.classroom.id, { first_name: "Koffi", last_name: "Yao" })
  const awa = await student(base.classroom.id, { first_name: "Awa", last_name: "Bamba" })
  const newExercise = (title: string) => base.newExercise(title, 1)
  const direction = () => signInAs("school_admin", {}, { schoolId: base.school.id })
  return { ...base, koffi, awa, newExercise, direction }
}
type World = Awaited<ReturnType<typeof world>>
async function homework({ classroom, koffi, newExercise }: World, title: string, score: number | null, given = {}, copy = {}) {
  const exercise = await newExercise(title)
  const work = await assign(classroom, exercise, given)
  const session = score === null ? null : await done(koffi.id, exercise.id, score, { classroom_assignment_id: work.id, ...copy })
  if (session && score) await recordMedal(session)
  return { work, session }
}

describe("GET, la fiche d'un élève", () => {
  test("CL-13 : numéro masqué, arrivée, chiffres, médailles, devoirs et « fait seul » avec leur note sur 20 ; ni pourcentage, ni palier, ni numéro entier", async () => {
    const here = await world()
    const { classroom, teacher, koffi, newExercise } = here
    await update("users", koffi.id, { contact: "0712345604" })
    await update("classroom_students", (await membership(koffi)).id, { joined_at: ago(2) })
    const { work, session } = await homework(here, "La méiose", 90)
    await homework(here, "Les volcans", null)
    const alone = await done(koffi.id, (await newExercise("Les fractions")).id, 75)
    await attempt(alone)

    const { text, ...file } = await read(await clientFor(teacher), classroom, koffi)
    expect(file).toMatchObject({
      classroom: { publicId: classroom.public_id, name: "3e 2" },
      student: { publicId: koffi.public_id, displayName: "Koffi Yao", contact: "07 •• •• •• 04", photoUrl: null },
      doneCount: 1,
      assignedCount: 2,
      badgeCounts: { bronze: 0, silver: 0, gold: 1, diamond: 0 },
      selfPracticeTotal: 1,
      selfPracticeDays: 30,
      canRemove: true,
      removing: false,
    })
    expect(file.student.joinedOn).toBe(day(-2))
    const rows = Object.fromEntries(file.assignments.map((row) => [row.exerciseTitle, row]))
    expect(rows["La méiose"]).toEqual({
      publicId: work.public_id,
      exerciseTitle: "La méiose",
      materialName: "SVT",
      materialCategory: "science",
      dueOn: null,
      status: "done",
      doneOn: day(0),
      trend: null,
      sessionsCount: 1,
      bestSessionPublicId: session?.public_id,
      gradeOn20: 18,
      medal: "gold",
    })
    expect(rows["Les volcans"]).toMatchObject({
      status: "pending",
      sessionsCount: null,
      bestSessionPublicId: null,
      gradeOn20: null,
      medal: null,
    })
    expect(file.selfPractice).toMatchObject([
      { sessionPublicId: alone.public_id, exerciseTitle: "Les fractions", completedOn: day(0), gradeOn20: 15, medal: "silver" },
    ])
    expect(text).not.toMatch(/0712345604|score|category"|classGrade|"best"|"id"/)
  })

  test("CA-I3 : les médailles comptées par palier ; une copie vide n'en gagne aucune, et n'a pas de note", async () => {
    const here = await world()
    for (const [title, score] of [
      ["Un", 55],
      ["Deux", 60],
      ["Trois", 75],
      ["Vide", 0],
    ] as const)
      await homework(here, title, score)
    const file = await read(await clientFor(here.teacher), here.classroom, here.koffi)
    expect([file.doneCount, file.badgeCounts]).toEqual([4, { bronze: 2, silver: 1, gold: 0, diamond: 0 }])
    expect(Object.fromEntries(file.assignments.map((row) => [row.exerciseTitle, [row.gradeOn20, row.medal]]))).toEqual({
      Un: [11, "bronze"],
      Deux: [12, "bronze"],
      Trois: [15, "silver"],
      Vide: [null, null],
    })
  })

  test("CL-13 : rendu en retard, ou pas fait et échu", async () => {
    const here = await world()
    const due_on = day(-3)
    await homework(here, "La méiose", 60, { due_on }, { started_at: ago(1, 1), completed_at: ago(1) })
    await homework(here, "Les volcans", null, { due_on })
    const { assignments } = await read(await clientFor(here.teacher), here.classroom, here.koffi)
    expect(Object.fromEntries(assignments.map(({ exerciseTitle, status, doneOn }) => [exerciseTitle, [status, doneOn]]))).toEqual({
      "La méiose": ["late", day(-1)],
      "Les volcans": ["overdue", null],
    })
  })

  test("sans devoir ni travail seul : tout est vide ; ?remove=1 ouvre la confirmation", async () => {
    const { classroom, teacher, koffi } = await world()
    const client = await clientFor(teacher)
    expect(await read(client, classroom, koffi, "?remove=1")).toMatchObject({
      assignedCount: 0,
      assignments: [],
      selfPractice: [],
      selfPracticeTotal: 0,
      removing: true,
    })
  })

  test("AS-24, B-011 : l'équipe et la direction lisent tous les devoirs, l'enseignant ceux de ses matières", async () => {
    const here = await world()
    await homework(here, "La méiose", null)
    const historian = await teacherOf({ school: here.school, classrooms: [here.classroom], materials: [await create("materials")] })
    const titles = async (client: Client) =>
      (await read(client, here.classroom, here.koffi)).assignments.map(({ exerciseTitle }) => exerciseTitle)
    expect(await titles(await signInAs("team"))).toEqual(["La méiose"])
    expect(await titles(await here.direction())).toEqual(["La méiose"])
    expect(await titles(await clientFor(historian))).toEqual([])
  })

  test("refus : élève, enseignant d'une autre classe, autre direction 403, même pour un élève parti ou inconnu ; le nom ne sort pas", async () => {
    const { school, classroom, koffi, awa, newClassroom } = await world()
    await leave(koffi.id)
    const outsider = await clientFor(await teacherOf({ school, classrooms: [await newClassroom()] }))
    for (const client of [await clientFor(awa), outsider, await signInAs("school_admin")])
      for (const pupil of [awa, koffi, { public_id: "inconnu" }]) {
        const { status, text } = await client.get(pathOf(classroom, pupil))
        expect([status, /Koffi|Awa/.test(text)]).toEqual([403, false])
      }
    await expectRights(`GET ${pathOf(classroom, koffi)}`, { visitor: 401, student: 403, teacher: 403 })
    expect(await events("followup_viewed")).toEqual([])
  })

  test("introuvable : élève parti, anonymisé, d'ailleurs ou inconnu ; classe inconnue ou archivée", async () => {
    const { classroom, teacher, koffi, awa, newClassroom } = await world()
    const ali = await student(classroom.id)
    await leave(awa.id)
    await update("users", ali.id, { anonymized_at: new Date() })
    const outsider = await student((await newClassroom()).id)
    const client = await clientFor(teacher)
    const status = async (room: { public_id: string }, pupil: { public_id: string }) => (await client.get(pathOf(room, pupil))).status
    for (const pupil of [awa, ali, outsider, { public_id: "inconnu" }]) expect(await status(classroom, pupil)).toBe(404)
    expect(await status({ public_id: "inconnue" }, koffi)).toBe(404)
    await update("classrooms", classroom.id, { status: "archived", archived_at: new Date() })
    expect(await status(classroom, koffi)).toBe(404)
  })

  test("ADR-0154 : la consultation s'écrit une fois par jour, sans l'identifiant public dans sa clé", async () => {
    const { school, classroom, teacher, koffi } = await world()
    const client = await clientFor(teacher)
    await read(client, classroom, koffi)
    await read(client, classroom, koffi)
    const [event, ...others] = await events("followup_viewed")
    expect(others).toEqual([])
    expect(event).toMatchObject({ user_id: teacher.id, role: "teacher", school_id: school.id, classroom_id: classroom.id })
    expect(event?.properties).toMatchObject({ object: "student" })
    const digest = createHash("sha256").update(`${teacher.id}:student:${koffi.public_id}:2026-10-12`).digest("hex")
    expect(event?.dedup_key).toBe(`view:${digest}`)
  })
})

describe("DELETE, « Retirer de la classe »", () => {
  const remove = (client: Client, classroom: { public_id: string }, pupil: { public_id: string }, body: object = {}) =>
    client.delete<{ redirect?: string; flash?: object }>(pathOf(classroom, pupil), body)
  const removed = { kind: "notice", message: expect.stringContaining("Koffi Yao") }

  test("IL-14 : depuis une liste, l'avis et la page se relit ; le compte et les copies restent", async () => {
    const { classroom, teacher, koffi, awa, newExercise } = await world()
    const copy = await done(koffi.id, (await newExercise("Un")).id, 70)
    const { status, json } = await remove(await clientFor(teacher), classroom, koffi)
    expect([status, json]).toEqual([200, { flash: removed }])
    const row = await membership(koffi)
    expect(row.left_at).not.toBeNull()
    expect([row.removed_at, row.removed_by_id]).toEqual([row.left_at, teacher.id])
    expect(await membership(awa)).toMatchObject({ left_at: null, removed_at: null })
    const kept = db().selectFrom("exercise_sessions").select("score_percent").where("id", "=", copy.id)
    expect(await kept.executeTakeFirst()).toEqual({ score_percent: 70 })
  })

  test("Q4 : depuis la fiche, retour à la page de la classe, celle de la direction pour elle ; la fiche n'existe plus", async () => {
    const { classroom, teacher, koffi, direction } = await world()
    const client = await clientFor(teacher)
    const back = await remove(client, classroom, koffi, { origin: "file" })
    expect(back.json).toEqual({ redirect: `/classrooms/${classroom.public_id}`, flash: removed })
    expect((await client.get(pathOf(classroom, koffi))).status).toBe(404)
    const again = await remove(await direction(), classroom, koffi, { origin: "file" })
    expect(again.json.redirect).toBe(`/school-admin/classrooms/${classroom.public_id}`)
  })

  test("IL-12 : la direction et l'équipe retirent ; IL-21 : un second retrait réussit et garde le premier départ", async () => {
    const { classroom, koffi, awa, direction } = await world()
    const admin = await direction()
    expect((await remove(admin, classroom, koffi)).status).toBe(200)
    const first = await membership(koffi)
    expect(first.removed_by_id).toBe(admin.user.id)
    const team = await signInAs("team")
    expect(await remove(team, classroom, koffi)).toMatchObject({ status: 200, json: { flash: removed } })
    expect(await membership(koffi)).toEqual(first)
    await remove(team, classroom, awa)
    expect((await membership(awa)).removed_by_id).toBe(team.user.id)
  })

  test("IL-12 : autre enseignant ou autre direction 404, élève 403, visiteur 401, classe archivée 403 ; rien n'est écrit", async () => {
    const { school, classroom, teacher, koffi, awa, newClassroom } = await world()
    const colleague = await clientFor(await teacherOf({ school, classrooms: [await newClassroom()] }))
    const refused = await remove(colleague, classroom, koffi)
    expect([refused.status, refused.text.includes("Koffi")]).toEqual([404, false])
    await expectRights(`DELETE ${pathOf(classroom, koffi)}`, { visitor: 401, school_admin: 404 }, { body: {} })
    expect((await remove(await clientFor(awa), classroom, koffi)).status).toBe(403)
    await update("classrooms", classroom.id, { status: "archived", archived_at: new Date() })
    const archived = await remove(await clientFor(teacher), classroom, koffi)
    expect([archived.status, archived.text.includes("Koffi")]).toEqual([403, false])
    expect(await membership(koffi)).toMatchObject({ left_at: null, removed_at: null })
  })

  test("un élève d'une autre classe, ou une classe inconnue : 404, le nom ne sort pas", async () => {
    const { classroom, teacher, koffi, newClassroom } = await world()
    const zoe = await create("users", { first_name: "Zoé", last_name: "Ailleurs" })
    await join((await newClassroom()).id, zoe.id, { primary: true })
    const client = await clientFor(teacher)
    const { status, text } = await remove(client, classroom, zoe)
    expect([status, /Zoé|Ailleurs/.test(text)]).toEqual([404, false])
    expect((await membership(zoe)).removed_at).toBeNull()
    expect((await remove(client, { public_id: "inconnue" }, koffi)).status).toBe(404)
    expect((await membership(koffi)).left_at).toBeNull()
  })
})
