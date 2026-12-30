import { db, jsonb } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { cookieJar, csrfToken, ensureCsrfSecret, newSession, SESSION_COOKIE, writeSession } from "@lnclass/rails-compat"
import { afterEach, describe, expect, vi } from "vitest"
import type { StudyRoomCopyModel, StudyRoomSaveReply } from "#contracts/classroom/study-room-copies.ts"
import privateRooms from "#server/api/classroom/private-study-rooms.routes.ts"
import routes from "#server/api/classroom/study-room-copies.routes.ts"
import invitations from "#server/api/classroom/study-room-invitations.routes.ts"
import * as lifecycle from "#server/api/classroom/study-room-lifecycle.ts"
import { keys } from "#server/config.ts"
import closing from "#server/jobs/classroom/close-study-room-session.job.ts"
import { studyRoomAnswerText } from "#web/screens/classroom/study-room-helper.ts"
import { createCourse, createQuestion, lessonWide } from "../../../catalog/queries/support.ts"
import { type Client, testApp, visitor, withDatabase } from "../../../support/index.ts"
import {
  HOME,
  inHalfAnHour,
  invitationsOf,
  issue,
  JOIN,
  pilotClassroom,
  studentIn,
  teacherIn,
  test,
  travelTo,
} from "./study-rooms-support.ts"

withDatabase()
const app = testApp([routes, invitations, privateRooms])
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const MINUTE = 60_000
const after = (at: Date, ms: number): Date => new Date(at.getTime() + ms)
const WRITTEN = { type: "written", prompt: "Explique la photosynthèse", details: "En trois lignes" }
type Session = { id: number; public_id: string }
type Given = Parameters<typeof create<"study_room_sessions">>[1]
type Room = { public_id: string }

/** Une classe, une élève, un camarade et leur professeur ; la séance commence dans dix minutes. */
async function setup() {
  const classroom = await pilotClassroom()
  const [student, peer, teacher] = [await studentIn(classroom), await studentIn(classroom), await teacherIn(classroom)]
  const starts = after(inHalfAnHour(), -20 * MINUTE)
  const ends = after(starts, 30 * MINUTE)
  const plan = (given: Given = {}) =>
    create("study_room_sessions", {
      classroom_id: classroom.id,
      organizer_id: teacher.user.id,
      title: "Révision du soir",
      starts_at: starts,
      ends_at: ends,
      custom_questions: jsonb([WRITTEN]),
      ...given,
    })
  const enrolled = async (given: Given = {}) => {
    const session = await plan(given)
    await takePart(session, student.user)
    return session
  }
  const path = (session: { public_id: string }, room: Room = classroom, kind = "classe") =>
    `${HOME}/${kind}/${room.public_id}/seances/${session.public_id}`
  return { classroom, student, peer, teacher, starts, ends, plan, enrolled, path }
}
const takePart = (session: Session, { id }: { id: number }) =>
  create("study_room_participations", { study_room_session_id: session.id, student_id: id })
const write = (client: Client, path: string, revision: unknown, answers: unknown) =>
  client.patch<StudyRoomSaveReply & { stored?: boolean; revision?: number; remaining?: number }>(`${path}/copie`, { revision, answers })
const read = (client: Client, path: string) => client.get<StudyRoomCopyModel & { redirect?: string }>(`${path}/copie`)
const copies = () => db().selectFrom("study_room_copies").selectAll().orderBy("id").execute()
const answers = async () => (await copies()).map((copy) => copy.answers)
const subjects = () => db().selectFrom("study_room_subjects").selectAll().execute()
const closedAt = async ({ id }: Session) =>
  (await db().selectFrom("study_room_sessions").select("closed_at").where("id", "=", id).executeTakeFirstOrThrow()).closed_at
const page = (path: string) => path.replace("/api", "")

describe("la fenêtre d'écriture", () => {
  test("une seconde avant l'échéance, la copie est prise ; à l'échéance exacte, elle est refusée", async () => {
    const { student, ends, enrolled, path } = await setup()
    const at = path(await enrolled())
    travelTo(after(ends, -1000))
    expect(await write(student, at, 1, { q1: "dernière minute" })).toMatchObject({
      status: 200,
      json: { status: "saved", stored: true, revision: 1, remaining: 1 },
    })
    travelTo(ends)
    expect(await write(student, at, 2, { q1: "trop tard" })).toMatchObject({ status: 409, json: { status: "expired" } })
    expect(await answers()).toEqual([{ q1: "dernière minute" }])
  })

  test("à l'échéance, l'heure seule refuse, même si rien n'a clos la séance", async () => {
    const { student, ends, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(ends, -MINUTE))
    await read(student, path(session))
    vi.spyOn(lifecycle, "settleSession").mockImplementation(async (row) => row)
    travelTo(ends)
    expect((await write(student, path(session), 1, { q1: "tardive" })).status).toBe(409)
    expect([await copies(), await closedAt(session)]).toEqual([[], null])
  })

  test("une séance supprimée pendant l'envoi : introuvable", async () => {
    const { student, starts, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(starts, MINUTE))
    vi.spyOn(lifecycle, "settleSession").mockImplementation(async (row) => {
      await db().deleteFrom("study_room_participations").where("study_room_session_id", "=", row.id).execute()
      await db().deleteFrom("study_room_sessions").where("id", "=", row.id).execute()
      return row
    })
    expect(await write(student, path(session), 1, { q1: "x" })).toMatchObject({ status: 404, json: { status: "not_found" } })
  })

  test("avant le début : refusée, rien n'est figé et la composition renvoie à la séance", async () => {
    const { student, starts, enrolled, path } = await setup()
    const at = path(await enrolled())
    travelTo(after(starts, -1000))
    expect(await write(student, at, 1, { q1: "avant" })).toMatchObject({ status: 409, json: { status: "expired" } })
    expect((await read(student, at)).json).toEqual({ redirect: page(at) })
    expect([await copies(), await subjects()]).toEqual([[], []])
    travelTo(starts)
    expect((await write(student, at, 1, { q1: "à l'heure" })).status).toBe(200)
  })

  test("une version ancienne ne remplace pas une récente, la même est sans effet", async () => {
    const { student, starts, enrolled, path } = await setup()
    const at = path(await enrolled())
    travelTo(after(starts, MINUTE))
    await write(student, at, 3, { q1: "récente" })
    expect(await write(student, at, 2, { q1: "ancienne" })).toMatchObject({ status: 200, json: { stored: false, revision: 3 } })
    expect((await write(student, at, 3, { q1: "répétée" })).json).toMatchObject({ stored: false })
    expect(await copies()).toMatchObject([{ revision: 3, answers: { q1: "récente" } }])
  })

  test("la clôture en retard et rejouée garde la version reçue, figée à l'échéance", async () => {
    const { student, ends, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(ends, -1000))
    await write(student, path(session), 1, { q1: "retenue" })
    travelTo(after(ends, 180 * MINUTE))
    for (let time = 0; time < 2; time++) await closing.perform({ sessionId: session.id })
    expect(await closedAt(session)).toEqual(ends)
    expect((await write(student, path(session), 2, { q1: "modifiée après" })).status).toBe(409)
    expect(await copies()).toMatchObject([{ answers: { q1: "retenue" }, frozen_at: ends }])
  })
})

describe("le sujet figé", () => {
  test("figé à la première ouverture : une leçon modifiée ensuite ne l'atteint pas", async () => {
    const { student, starts, enrolled, path } = await setup()
    const course = await createCourse()
    const exercise = await lessonWide(course, { questions: 1 })
    const session = await enrolled(lesson(course, exercise))
    travelTo(after(starts, MINUTE))
    const { json } = await read(student, path(session))
    expect(json.questions.map(({ key, prompt }) => [key, prompt])).toEqual([["q1", "<p>Question 1</p>"]])
    await db().updateTable("questions").set({ content: "<p>Changé après le début</p>" }).where("exercise_id", "=", exercise.id).execute()
    expect((await read(student, path(session))).json.questions).toEqual(json.questions)
    expect(await subjects()).toHaveLength(1)
  })

  test("ni bonne réponse, ni explication, ni tolérance ne partent pendant la composition", async () => {
    const { student, starts, enrolled, path } = await setup()
    const course = await createCourse()
    const exercise = await lessonWide(course, { questions: 0 })
    await createQuestion(exercise, "fill_blank", ["Yamoussoukro"], { content: "La capitale est ___", explanation: "EXPLICATION SECRETE" })
    await createQuestion(exercise, "numeric", ["42"], { content: "Combien ?", numeric_tolerance: 0.5, unit: "cm" })
    await createQuestion(exercise, "ordering", ["premier", "deuxième", "troisième"])
    await createQuestion(exercise, "matching", [
      ["gauche1", "droite1"],
      ["gauche2", "droite2"],
      ["gauche3", "droite3"],
    ])
    await createQuestion(exercise, "written", [])
    await createQuestion(exercise, "single_choice", ["Juste", "Faux A", "Faux B"], { right: 1, explanation: "AUTRE EXPLICATION" })
    const session = await enrolled(lesson(course, exercise))
    travelTo(after(starts, MINUTE))
    const { json, text } = await read(student, path(session))
    expect(text).not.toMatch(/Yamoussoukro|EXPLICATION|toleran|correct/i)
    expect(json.questions.map(({ input }) => input)).toEqual(["blanks_text", "blanks_text", "order", "match", "long_text", "choice_one"])
    expect(json.questions[1]).toMatchObject({ blanks: 1, unit: "cm", type: "numeric" })
    expect(json.questions[3]?.options.map((option) => option.text)).toEqual(["gauche1", "gauche2", "gauche3"])
    expect(json.questions[3]?.choices.map((choice) => choice.text).toSorted()).toEqual(["droite1", "droite2", "droite3"])
    expect(json.questions[5]?.options).toHaveLength(3)
    // Aucun numéro interne.
    for (const { id } of [session, student.user, exercise]) expect(text).not.toMatch(new RegExp(`:${id}[,}]`))
    expect((await subjects())[0]?.corrections).toMatchObject({
      q1: { accepted: [["Yamoussoukro"]], explanation: "EXPLICATION SECRETE" },
      q6: { correct: ["o1"] },
    })
  })

  test("l'énoncé d'un exercice précède sa première question seulement", async () => {
    const { student, starts, enrolled, path } = await setup()
    const course = await createCourse()
    const statement = "Dans le triangle ABC, on sait que AB = 3."
    const exercise = await lessonWide(course, { questions: 0, title: "Thalès", statement })
    await createQuestion(exercise, "numeric", [], { content: "Combien ?", numeric_tolerance: 0.5 })
    await createQuestion(exercise, "written", [])
    const session = await enrolled(lesson(course, exercise))
    travelTo(after(starts, MINUTE))
    const { questions } = (await read(student, path(session))).json
    expect(questions.map((row) => [row.exercise, row.statement])).toEqual([
      ["Thalès", statement],
      [null, null],
    ])
    expect((await subjects())[0]?.corrections).toMatchObject({ q1: { values: [""] } })
  })

  test("choix multiple et sélection ont leurs propositions", async () => {
    const { student, starts, enrolled, path } = await setup()
    const course = await createCourse()
    const exercise = await lessonWide(course, { questions: 0 })
    await createQuestion(exercise, "multiple_correct_2", ["M0", "M1", "M2", "M3"], { right: 2 })
    await createQuestion(exercise, "select", ["S0", "S1", "S2"], { right: 1 })
    const session = await enrolled(lesson(course, exercise))
    travelTo(starts)
    const { questions } = (await read(student, path(session))).json
    expect(questions).toMatchObject([
      { input: "choice_many", pick: 2, options: { length: 4 } },
      { input: "blanks_select", blanks: 1, blankOptions: [{ length: 3 }] },
    ])
  })

  test("« Vrai ou faux » d'un sujet libre se choisit, puis se relit par son mot", async () => {
    const { student, starts, enrolled, path } = await setup()
    const session = await enrolled({
      custom_questions: jsonb([{ type: "true_false", prompt: "Le Soleil est une étoile.", details: "" }]),
    })
    travelTo(after(starts, MINUTE))
    const [question] = (await read(student, path(session))).json.questions
    expect(question).toMatchObject({ input: "choice_one", options: [{ text: "Vrai" }, { text: "Faux" }] })
    expect((await write(student, path(session), 1, { q1: "o1" })).status).toBe(200)
    expect(question && studyRoomAnswerText(question, "o1")).toBe("Vrai")
  })
})

describe("la copie", () => {
  test("arrivé après le début, il reste le temps du serveur ; la copie se reprend où elle en est", async () => {
    const { student, classroom, starts, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(starts, 12 * MINUTE))
    const first = await read(student, path(session))
    expect(first.json).toEqual({
      publicId: session.public_id,
      railsDraftKey: `lnclass:study-room:${session.public_id}:${student.user.id}`,
      title: "Révision du soir",
      room: { kind: "classe", publicId: classroom.public_id, name: classroom.name },
      remaining: 1080,
      revision: 0,
      answers: {},
      questions: [expect.objectContaining({ key: "q1", input: "long_text", prompt: WRITTEN.prompt, details: WRITTEN.details })],
    })
    await write(student, path(session), 1, { q1: "ma copie" })
    expect((await read(student, path(session))).json).toMatchObject({ revision: 1, answers: { q1: "ma copie" } })
  })

  test("chacun relit sa copie de la séance ouverte, sur le sujet de cette séance", async () => {
    const { student, peer, starts, enrolled, path } = await setup()
    const first = await enrolled()
    const second = await enrolled({ custom_questions: jsonb([{ ...WRITTEN, prompt: "Explique la respiration" }]) })
    await takePart(first, peer.user)
    travelTo(after(starts, MINUTE))
    await write(student, path(first), 1, { q1: "photosynthèse" })
    await write(student, path(second), 2, { q1: "respiration" })
    await write(peer, path(first), 3, { q1: "copie du camarade" })
    const shown = async (client: Client, session: Session) => {
      const { questions, revision, answers } = (await read(client, path(session))).json
      return [questions[0]?.prompt, revision, answers.q1]
    }
    expect(await shown(student, first)).toEqual(["Explique la photosynthèse", 1, "photosynthèse"])
    expect(await shown(student, second)).toEqual(["Explique la respiration", 2, "respiration"])
    expect(await shown(peer, first)).toEqual(["Explique la photosynthèse", 3, "copie du camarade"])
  })

  test("jamais gardée par un cache, ni la réponse à un enregistrement", async () => {
    const { student, starts, enrolled, path } = await setup()
    const at = path(await enrolled())
    travelTo(after(starts, MINUTE))
    for (const reply of [await read(student, at), await write(student, at, 1, { q1: "x" })])
      expect([reply.status, reply.headers.get("Cache-Control")]).toEqual([200, "no-store"])
  })

  test("des réponses mal formées sont refusées ; absentes, la copie est vide", async () => {
    const { student, starts, enrolled, path } = await setup()
    const at = path(await enrolled())
    travelTo(after(starts, MINUTE))
    for (const [revision, given] of [
      [1, { q9: "inconnue" }],
      [1, { q1: "x".repeat(2001) }],
      ["x", { q1: "sans version" }],
      [undefined, { q1: "sans version" }],
      [2_147_483_648, { q1: "version plus grande que la colonne" }],
    ])
      expect(await write(student, at, revision, given)).toMatchObject({ status: 422, json: { status: "invalid" } })
    expect(await copies()).toEqual([])
    expect((await write(student, at, 1, undefined)).status).toBe(200)
    expect(await answers()).toEqual([{}])
  })
})

describe("qui compose", () => {
  test("un participant retiré : 403, et la composition renvoie à la séance", async () => {
    const { student, teacher, starts, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(starts, MINUTE))
    await write(student, path(session), 1, { q1: "avant le retrait" })
    await db().updateTable("study_room_participations").set({ removed_at: new Date(), removed_by_id: teacher.user.id }).execute()
    expect(await write(student, path(session), 2, { q1: "après" })).toMatchObject({ status: 403, json: { status: "forbidden" } })
    expect((await read(student, path(session))).json).toEqual({ redirect: page(path(session)) })
    expect(await answers()).toEqual([{ q1: "avant le retrait" }])
  })

  test("un élève non inscrit : 403 ; un professeur : 404", async () => {
    const { peer, teacher, starts, plan, enrolled, path } = await setup()
    // Une camarade est inscrite à cette séance ; lui, seulement à une autre.
    const at = path(await enrolled())
    await takePart(await plan({ title: "Une autre séance" }), peer.user)
    travelTo(after(starts, MINUTE))
    expect((await write(peer, at, 1, { q1: "intrus" })).status).toBe(403)
    expect((await read(peer, at)).json).toEqual({ redirect: page(at) })
    expect([(await read(teacher, at)).status, (await write(teacher, at, 1, { q1: "prof" })).status]).toEqual([404, 404])
    expect(await copies()).toEqual([])
  })

  test("une autre classe, un autre établissement, une séance inconnue : 404, rien de figé", async () => {
    const { classroom, student, starts, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(starts, MINUTE))
    const { school_id, level_id } = classroom
    const outsiders = [await studentIn(await pilotClassroom({ school_id, level_id })), await studentIn(await pilotClassroom())]
    for (const outsider of outsiders)
      expect([(await read(outsider, path(session))).status, (await write(outsider, path(session), 1, { q1: "x" })).status]).toEqual([
        404, 404,
      ])
    const unknown = path({ public_id: "inconnue" })
    expect([(await read(student, unknown)).status, (await write(student, unknown, 1, { q1: "x" })).status]).toEqual([404, 404])
    expect(await visitor().get(`${path(session)}/copie`)).toMatchObject({ status: 401, json: { redirect: "/login" } })
    expect([await copies(), await subjects()]).toEqual([[], []])
  })

  test("une adhésion révoquée ferme la salle privée ; un non-membre n'y entre pas", async () => {
    const { student, peer, starts, plan, path } = await setup()
    const room = await create("private_study_rooms", { owner_id: student.user.id, name: "Salle du soir" })
    const session = await plan({ classroom_id: null, private_study_room_id: room.id, organizer_id: student.user.id })
    const at = path(session, room, "privees")
    travelTo(after(starts, MINUTE))
    expect([(await read(peer, at)).status, (await write(peer, at, 1, { q1: "intrus" })).status]).toEqual([404, 404])
    expect([await copies(), await subjects()]).toEqual([[], []])
    const membership = await create("private_study_room_memberships", { private_study_room_id: room.id, student_id: peer.user.id })
    await takePart(session, peer.user)
    expect((await write(peer, at, 1, { q1: "ok" })).status).toBe(200)
    await db().updateTable("private_study_room_memberships").set({ revoked_at: new Date() }).where("id", "=", membership.id).execute()
    expect((await write(peer, at, 2, { q1: "non" })).status).toBe(404)
  })

  test("un professeur invité ne compose pas, invitation valable ou révoquée", async () => {
    const { student, starts, plan, path } = await setup()
    const room = await create("private_study_rooms", { owner_id: student.user.id, name: "Salle du soir" })
    const session = await plan({ classroom_id: null, private_study_room_id: room.id, organizer_id: student.user.id })
    const guest = visitor()
    await guest.post(JOIN, { code: await issue(student, room, "teacher", "Professeur invité") })
    const at = path(session, room, "invite")
    travelTo(after(starts, MINUTE))
    const statuses = async () => [(await read(guest, at)).status, (await write(guest, at, 1, { q1: "invité" })).status]
    expect(await statuses()).toEqual([404, 404])
    const [invitation] = await invitationsOf(room)
    await db()
      .updateTable("private_study_room_invitations")
      .set({ revoked_at: new Date() })
      .where("id", "=", invitation?.id ?? 0)
      .execute()
    expect(await statuses()).toEqual([404, 404])
    expect([await copies(), await subjects()]).toEqual([[], []])
  })
})

/** Une séance tirée d'un exercice de la leçon. */
const lesson = (course: { id: number }, exercise: { public_id: string }): Given => ({
  title: "Depuis la leçon",
  course_id: course.id,
  sheet_key: "sujet-1",
  exercise_public_ids: [exercise.public_id],
  custom_questions: jsonb([]),
})

/** Une copie ouverte dans une page de Rails avant la bascule : study_room_copy_controller.js, à la même adresse sans /api. */
describe("une page de Rails restée ouverte", () => {
  /** `new URLSearchParams([...entries, ["revision", String(revision)]])` et ses deux en-têtes. */
  const fromRails = (client: Client) => {
    const { session, secret } = ensureCsrfSecret(newSession())
    client.cookies.set(SESSION_COOKIE, writeSession(cookieJar(keys()), session))
    return async (path: string, body: URLSearchParams | FormData, headers: Record<string, string> = {}) => {
      const reply = await (await app).request(`${page(path)}/copie`, {
        method: "PATCH",
        body,
        headers: {
          Accept: "application/json",
          "X-CSRF-Token": csrfToken(secret),
          Cookie: [...client.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
          Origin: "http://localhost",
          "Sec-Fetch-Site": "same-origin",
          ...headers,
        },
      })
      return [reply.status, await reply.json()]
    }
  }
  const sent = (revision: unknown, text = "la chlorophylle") =>
    new URLSearchParams([
      ["answers[q1]", text],
      ["revision", String(revision)],
    ])

  test("sa saisie est gardée, avec la réponse que son script lit ; notre écran la reprend", async () => {
    const { student, starts, enrolled, path } = await setup()
    const session = await enrolled({ custom_questions: jsonb([1, 2, 3, 4].map((n) => ({ ...WRITTEN, prompt: `Question ${n}` }))) })
    travelTo(after(starts, MINUTE))
    const save = fromRails(student)
    const entries: [string, string][] = [
      ["answers[q1]", "deux\nlignes & « accents » + 100 %"],
      ["answers[q2][]", ""],
      ["answers[q2][]", "Yamoussoukro"],
      ["answers[q3][o1]", "2"],
      ["answers[q3][o2]", "1"],
      ["answers[q4]", ""],
      ["revision", "3"],
    ]
    const reply = { status: "saved", stored: true, revision: 3, remaining: 29 * 60 }
    expect(await save(path(session), new URLSearchParams(entries))).toEqual([200, reply])
    const kept = await answers()
    expect(kept[0]).toMatchObject({ q1: "deux\nlignes & « accents » + 100 %", q2: ["", "Yamoussoukro"], q3: { o1: "2", o2: "1" } })
    expect((await read(student, path(session))).json).toMatchObject({
      revision: 3,
      answers: { q1: "deux\nlignes & « accents » + 100 %" },
      // L'adresse du brouillon de cette page sur l'appareil : le numéro de la lectrice, jamais celui d'un autre.
      railsDraftKey: `lnclass:study-room:${session.public_id}:${student.user.id}`,
    })

    const form = new FormData()
    for (const [name, value] of entries) form.append(name, name === "revision" ? "4" : value)
    expect(await save(path(session), form)).toEqual([200, { ...reply, revision: 4 }])
    // Un formulaire multipart porte ses fins de ligne en CRLF, comme en Rails.
    const viaForm = { ...Object(kept[0]), q1: "deux\r\nlignes & « accents » + 100 %" }
    expect((await answers())[0]).toEqual(viaForm)
    expect(await save(path(session), sent(2, "dépassée"))).toEqual([200, { ...reply, stored: false, revision: 4 }])
    expect((await answers())[0]).toEqual(viaForm)
  })

  test("les refus gardent leurs statuts : 422, 409, 404", async () => {
    const { student, peer, starts, ends, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(starts, MINUTE))
    const save = fromRails(student)
    for (const revision of ["", "abc", "1.5"])
      expect(await save(path(session), sent(revision)), revision).toEqual([422, { status: "invalid" }])
    expect(await fromRails(peer)(path(session), sent(1))).toEqual([403, { status: "forbidden" }])
    expect((await save(path({ public_id: "inconnue" }), sent(1)))[0]).toBe(404)
    travelTo(ends)
    expect(await save(path(session), sent(1))).toEqual([409, { status: "expired" }])
    expect(await copies()).toEqual([])
  })

  test("sans jeton, sans session ou venue d'ailleurs : rien n'est écrit, et le script garde le brouillon", async () => {
    const { student, starts, enrolled, path } = await setup()
    const session = await enrolled()
    travelTo(after(starts, MINUTE))
    const save = fromRails(student)
    const foreign = csrfToken(ensureCsrfSecret(newSession()).secret)
    // Ni 404, ni 422 : le script y voit un refus définitif et abandonne le brouillon.
    for (const token of ["", foreign]) expect((await save(path(session), sent(1), { "X-CSRF-Token": token }))[0]).toBe(401)
    expect((await fromRails(visitor())(path(session), sent(1)))[0]).toBe(401)
    expect((await save(path(session), sent(1), { "Sec-Fetch-Site": "cross-site", Origin: "https://ailleurs.test" }))[0]).toBe(422)
    const many = new URLSearchParams(Array.from({ length: 5000 }, () => ["answers[q1][]", ""]))
    expect((await save(path(session), many))[0]).toBe(400)
    expect(await copies()).toEqual([])
  })
})
