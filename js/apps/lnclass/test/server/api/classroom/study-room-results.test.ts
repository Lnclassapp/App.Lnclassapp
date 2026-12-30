import { db, jsonb } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { afterEach, describe, expect, vi } from "vitest"
import type { StudyRoomResultsModel } from "#contracts/classroom/study-room-results.ts"
import privateRooms from "#server/api/classroom/private-study-rooms.routes.ts"
import copyRoutes from "#server/api/classroom/study-room-copies.routes.ts"
import invitations from "#server/api/classroom/study-room-invitations.routes.ts"
import routes from "#server/api/classroom/study-room-results.routes.ts"
import { StudyRoomSubjectBuilder } from "#server/infrastructure/classroom/queries/study-room-subject-builder.ts"
import purge from "#server/jobs/classroom/purge-study-room-results.job.ts"
import { createCourse, createQuestion, joinClassroom, lessonWide } from "../../../catalog/queries/support.ts"
import { type Client, clientFor, type SignedInClient, testApp, visitor, withDatabase } from "../../../support/index.ts"
import {
  HOME,
  inHalfAnHour,
  invitationsOf,
  issue,
  JOIN,
  pilotClassroom,
  sessionEnding,
  studentIn,
  teacherIn,
  test,
  travelTo,
} from "./study-rooms-support.ts"

withDatabase()
testApp([routes, copyRoutes, invitations, privateRooms])
afterEach(() => void vi.useRealTimers())

const MINUTE = 60_000
const GRADE_REFUSED = "La note n’a pas pu être enregistrée. Vérifie la note et l’appréciation."
const later = (at: Date, ms = MINUTE): Date => new Date(at.getTime() + ms)
type Session = { id: number; public_id: string }
type Results = StudyRoomResultsModel & { redirect?: string; flash?: { kind: string; message: string } }
type Room = { public_id: string }
type User = SignedInClient["user"]

/** Une classe, deux élèves qui composent, une absente et leur professeur. */
async function setup() {
  const classroom = await pilotClassroom()
  const student = await studentIn(classroom, { first_name: "Awa", last_name: "Koné" })
  const peer = await studentIn(classroom, { first_name: "Zanzibar", last_name: "Zorrino" })
  const absent = await studentIn(classroom, { first_name: "Mariam", last_name: "Touré" })
  const teacher = await teacherIn(classroom)
  const ends = inHalfAnHour()
  const session = async (questions = 1) => {
    const built = await sessionEnding(ends, {
      classroom_id: classroom.id,
      organizer_id: teacher.user.id,
      title: "Révision du soir",
      custom_questions: jsonb(
        ["Explique la photosynthèse", "Écris un paragraphe"]
          .slice(0, questions)
          .map((prompt) => ({ type: "written", prompt, details: "" })),
      ),
    })
    await takePart(built, student.user, { q1: "ma copie" })
    await takePart(built, peer.user, { q1: "copie du camarade" })
    return built
  }
  const path = (of: Session, room: Room = classroom, kind = "classe") => `${HOME}/${kind}/${room.public_id}/seances/${of.public_id}`
  const roomOf = async (...members: User[]) => {
    const room = await create("private_study_rooms", { owner_id: student.user.id, name: "Salle du soir" })
    for (const member of members) await create("private_study_room_memberships", { private_study_room_id: room.id, student_id: member.id })
    const held = await sessionEnding(ends, { private_study_room_id: room.id, organizer_id: student.user.id, title: "Privée" })
    return { room, session: held }
  }
  return { classroom, student, peer, absent, teacher, ends, session, path, roomOf }
}
/** Le sujet figé par le serveur, puis la copie reçue. */
async function takePart(session: Session & { starts_at: Date; ends_at: Date }, student: User, answers: Record<string, string | string[]>) {
  await create("study_room_participations", { study_room_session_id: session.id, student_id: student.id })
  const frozen = await db()
    .selectFrom("study_room_subjects")
    .select("id")
    .where("study_room_session_id", "=", session.id)
    .executeTakeFirst()
  if (!frozen) {
    const row = await db().selectFrom("study_room_sessions").selectAll().where("id", "=", session.id).executeTakeFirstOrThrow()
    const built = await new StudyRoomSubjectBuilder().call(row)
    if (!built) throw new Error("sujet vide")
    await create("study_room_subjects", {
      study_room_session_id: session.id,
      questions: jsonb(built.questions),
      corrections: jsonb(built.corrections),
      frozen_at: session.starts_at,
    })
  }
  await create("study_room_copies", {
    study_room_session_id: session.id,
    student_id: student.id,
    answers: jsonb(answers),
    revision: 1,
    saved_at: later(session.starts_at, 5 * MINUTE),
    frozen_at: session.ends_at,
  })
}
const grade = (
  session: Session,
  student: User,
  teacher: User,
  mark: number,
  points: Record<string, number> = {},
  comment: string | null = null,
) =>
  create("study_room_grades", {
    study_room_session_id: session.id,
    student_id: student.id,
    mark,
    question_points: jsonb(points),
    comment,
    graded_by_id: teacher.id,
  })
const removed = (session: Session, student: User, teacher: User) =>
  db()
    .updateTable("study_room_participations")
    .set({ removed_at: new Date(), removed_by_id: teacher.id })
    .where("study_room_session_id", "=", session.id)
    .where("student_id", "=", student.id)
    .execute()
const read = (client: Client, path: string) => client.get<Results>(`${path}/resultats`)
const publish = (client: Client, path: string, entries: unknown) => client.patch<Results>(`${path}/corrige`, { entries })
const mark = (client: Client, path: string, student: User, body: object) =>
  client.patch<Results>(`${path}/notes/${student.public_id}`, body)
const grades = async () =>
  (await db().selectFrom("study_room_grades").selectAll().orderBy("id").execute()).map((row) => ({ ...row, mark: Number(row.mark) }))
const keys = () => db().selectFrom("study_room_answer_keys").selectAll().orderBy("id").execute()
const page = (path: string) => path.replace("/api", "")
const answersOf = ({ copies }: Results) => copies.map(({ answers }) => answers.q1)
const ranks = ({ ranking }: Results) => ranking.map((row) => [row.rank, row.own ? "Toi" : row.name, row.mark])

describe("l'ouverture des résultats", () => {
  test("avant l'échéance, personne ne lit les réponses ; l'échéance exacte les ouvre et clôt la séance", async () => {
    const { student, teacher, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends, -1000))
    for (const client of [student, teacher]) expect((await read(client, path(held))).json).toEqual({ redirect: page(path(held)) })
    travelTo(ends)
    const { status, json } = await read(student, path(held))
    expect([status, answersOf(json)]).toEqual([200, expect.arrayContaining(["ma copie", "copie du camarade"])])
    const row = await db().selectFrom("study_room_sessions").select("closed_at").where("id", "=", held.id).executeTakeFirstOrThrow()
    expect(row.closed_at).toEqual(ends)
  })

  test("avant la clôture, publier ou noter renvoie à la séance, sans rien écrire", async () => {
    const { student, teacher, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends, -1000))
    expect((await publish(teacher, path(held), { q1: "tôt" })).json).toEqual({ redirect: page(path(held)) })
    expect((await mark(teacher, path(held), student.user, { marks: { q1: "correct" } })).json).toEqual({ redirect: page(path(held)) })
    expect([await keys(), await grades()]).toEqual([[], []])
  })

  test("une séance inconnue ou que personne n'a ouverte n'a pas de résultats", async () => {
    const { classroom, teacher, ends, path } = await setup()
    const unopened = await sessionEnding(ends, { classroom_id: classroom.id, organizer_id: teacher.user.id, title: "Vide" })
    travelTo(later(ends))
    expect((await read(teacher, path({ id: 0, public_id: "inconnue" }))).status).toBe(404)
    expect((await read(teacher, path(unopened))).status).toBe(404)
  })

  test("la conservation finit avec l'année scolaire : résultats refusés, puis supprimés ; la séance reste", async () => {
    const { student, ends, path, roomOf } = await setup()
    const { room, session: held } = await roomOf()
    await takePart(held, student.user, { q1: "ma copie" })
    await create("study_room_answer_keys", {
      study_room_session_id: held.id,
      entries: jsonb({ q1: "k" }),
      published_by_id: student.user.id,
      published_at: ends,
    })
    await grade(held, student.user, student.user, 10)
    const at = path(held, room, "privees")
    const september = Date.UTC(ends.getUTCFullYear() + (ends.getUTCMonth() >= 8 ? 1 : 0), 8, 1)
    travelTo(new Date(september - MINUTE))
    expect((await read(await clientFor(student.user), at)).json).toMatchObject({ title: "Privée" })
    expect(await purge.perform({})).toMatchObject({ copies: 0, grades: 0 })
    travelTo(new Date(september + 6 * 60 * MINUTE))
    expect((await read(await clientFor(student.user), at)).json).toEqual({ redirect: page(at) })
    expect(await purge.perform({})).toEqual({ copies: 1, subjects: 1, answerKeys: 1, grades: 1 })
    expect(await db().selectFrom("study_room_sessions").select("id").where("id", "=", held.id).execute()).toHaveLength(1)
  })
})

describe("ce que chacun lit", () => {
  test("un participant compare question par question ; corrigé à venir, pas de note", async () => {
    const { student, peer, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends))
    const { json, headers, text } = await read(student, path(held))
    expect(headers.get("Cache-Control")).toBe("no-store")
    expect(answersOf(json).toSorted()).toEqual(["copie du camarade", "ma copie"])
    expect(json).toMatchObject({ key: { kind: "pending" }, canReadCopies: true, canGrade: false, canPublish: false })
    expect(json.copies.map((copy) => [copy.mark, copy.studentPublicId])).toEqual([
      [null, null],
      [null, null],
    ])
    // Ni nom entier, ni identifiant d'un camarade.
    for (const hidden of [peer.user.last_name, peer.user.public_id]) expect(text).not.toContain(hidden)
  })

  test("un membre qui n'a pas composé voit le sujet et le corrigé, jamais les copies", async () => {
    const { absent, teacher, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends))
    await publish(teacher, path(held), { q1: "Une plante fabrique son sucre." })
    const { json, text } = await read(absent, path(held))
    expect(json).toMatchObject({
      questions: [{ prompt: "Explique la photosynthèse" }],
      key: { kind: "manual", entries: { q1: { text: "Une plante fabrique son sucre." } } },
      copies: [],
      canReadCopies: false,
    })
    expect(text).not.toMatch(/copie du camarade|ma copie/)
  })

  test("un participant retiré est refusé avant et après, et n'apparaît plus à personne", async () => {
    const { student, peer, teacher, ends, session, path } = await setup()
    const held = await session()
    await removed(held, peer.user, teacher.user)
    for (const at of [later(ends, -1000), later(ends)]) {
      travelTo(at)
      expect((await read(peer, path(held))).status).toBe(404)
    }
    for (const client of [student, teacher]) expect((await read(client, path(held))).text).not.toMatch(/copie du camarade|Zanzibar/)
    expect((await mark(teacher, path(held), peer.user, { marks: { q1: "correct" } })).status).toBe(404)
    expect(await grades()).toEqual([])
  })

  test("une autre classe, un autre établissement, un visiteur : refusés", async () => {
    const { classroom, ends, session, path } = await setup()
    const held = await session()
    const { school_id, level_id } = classroom
    const outsiders = [await studentIn(await pilotClassroom({ school_id, level_id })), await studentIn(await pilotClassroom())]
    travelTo(later(ends))
    for (const outsider of outsiders)
      expect([(await read(outsider, path(held))).status, (await publish(outsider, path(held), { q1: "x" })).status]).toEqual([404, 404])
    expect((await read(visitor(), path(held))).status).toBe(401)
    expect(await keys()).toEqual([])
  })

  test("un professeur de l'établissement sans cette classe ne lit, ne publie et ne note rien", async () => {
    const { classroom, student, ends, session, path } = await setup()
    const held = await session()
    const { school_id, level_id } = classroom
    const stranger = await teacherIn(await pilotClassroom({ school_id, level_id }))
    travelTo(later(ends))
    expect([
      (await read(stranger, path(held))).status,
      (await publish(stranger, path(held), { q1: "x" })).status,
      (await mark(stranger, path(held), student.user, { marks: { q1: "correct" } })).status,
    ]).toEqual([404, 404, 404])
    expect([await keys(), await grades()]).toEqual([[], []])
  })

  test("une salle privée ne montre ses résultats qu'à ses membres", async () => {
    const { student, peer, absent, teacher, ends, path, roomOf } = await setup()
    const { room, session: held } = await roomOf(peer.user)
    for (const { user } of [student, peer]) await takePart(held, user, { q1: `réponse de ${user.first_name}` })
    travelTo(later(ends))
    const at = path(held, room, "privees")
    expect(answersOf((await read(peer, at)).json)).toContain("réponse de Awa")
    expect([(await read(absent, at)).status, (await read(teacher, at)).status]).toEqual([404, 404])
  })
})

describe("un professeur invité", () => {
  async function invited(role = "teacher") {
    const all = await setup()
    const { room, session: held } = await all.roomOf()
    await takePart(held, all.student.user, { q1: "copie de l'organisateur" })
    const guest = role === "teacher" ? visitor() : all.absent
    await guest.post(JOIN, { code: await issue(all.student, room, role, role === "teacher" ? "Professeur invité" : undefined) })
    const [invitation] = await invitationsOf(room)
    if (!invitation) throw new Error("invitation absente")
    travelTo(later(all.ends))
    return { ...all, room, guest, invitation, at: all.path(held, room, "invite"), own: all.path(held, room, "privees") }
  }

  test("lit et note ; l'élève qui organise publie ; l'invitation révoquée est refusée", async () => {
    const { student, guest, invitation, at, own } = await invited()
    expect((await publish(student, own, { q1: "Corrigé de l'élève organisateur" })).json.redirect).toBe(`${page(own)}/resultats`)
    expect(await keys()).toMatchObject([{ published_by_id: student.user.id, published_by_invitation_id: null }])
    const { status, json } = await read(guest, at)
    expect([status, answersOf(json)]).toEqual([200, ["copie de l'organisateur"]])
    expect(json).toMatchObject({ canGrade: true, copies: [{ studentPublicId: student.user.public_id }] })
    expect((await mark(guest, at, student.user, { marks: { q1: "correct" }, comment: "Bien" })).json.redirect).toBe(`${page(at)}/resultats`)
    expect(await grades()).toMatchObject([{ mark: 20, comment: "Bien", graded_by_id: null, graded_by_invitation_id: invitation.id }])
    await db().updateTable("private_study_room_invitations").set({ revoked_at: new Date() }).where("id", "=", invitation.id).execute()
    expect([(await read(guest, at)).status, (await mark(guest, at, student.user, { marks: { q1: "wrong" } })).status]).toEqual([404, 404])
    expect(await grades()).toMatchObject([{ mark: 20 }])
  })

  test("avant la clôture, l'organisateur, un membre absent et le professeur invité sont renvoyés à la séance", async () => {
    const { student, absent, ends, room, guest, at, own } = await invited()
    await create("private_study_room_memberships", { private_study_room_id: room.id, student_id: absent.user.id })
    travelTo(later(ends, -1000))
    const early = { q1: "trop tôt" }
    for (const [reply, back] of [
      [await publish(student, own, early), own],
      [await read(absent, own), own],
      [await read(guest, at), at],
      [await publish(guest, at, early), at],
      [await mark(guest, at, student.user, { marks: { q1: "correct" } }), at],
    ] as const)
      expect(reply.json).toEqual({ redirect: page(back) })
    expect([await keys(), await grades()]).toEqual([[], []])
  })

  test("publie le corrigé de la salle", async () => {
    const { guest, invitation, at } = await invited()
    expect((await publish(guest, at, { q1: "Corrigé invité" })).json.redirect).toBe(`${page(at)}/resultats`)
    expect(await keys()).toMatchObject([{ published_by_id: null, published_by_invitation_id: invitation.id }])
  })

  test("une invitation d'élève n'ouvre pas l'accès invité", async () => {
    const { guest, at } = await invited("student")
    expect([(await read(guest, at)).status, (await publish(guest, at, { q1: "x" })).status]).toEqual([404, 404])
  })
})

describe("le corrigé et les notes", () => {
  test("publié une fois ; chaque réponse juste ou fausse ; la note est calculée et le classement se lit", async () => {
    const { student, peer, teacher, ends, session, path } = await setup()
    const held = await session(2)
    const at = path(held)
    travelTo(later(ends))
    expect((await read(teacher, at)).json).toMatchObject({
      canPublish: true,
      scale: { q1: 10, q2: 10 },
      ranking: [{ mark: null }, { mark: null }],
    })
    expect((await publish(teacher, at, { q1: "Le corrigé du professeur" })).json).toMatchObject({
      redirect: `${page(at)}/resultats`,
      flash: { kind: "notice", message: "Corrigé publié." },
    })
    expect((await publish(teacher, at, { q1: "Un second corrigé" })).json).toMatchObject({
      redirect: `${page(at)}/resultats`,
      flash: { kind: "alert", message: "Un corrigé était déjà publié : le tien n’a pas été enregistré." },
    })
    expect(await keys()).toMatchObject([{ entries: { q1: "Le corrigé du professeur" }, published_by_id: teacher.user.id }])

    await mark(teacher, at, student.user, { marks: { q1: "correct", q2: "wrong" }, comment: "Bonne copie" })
    await mark(teacher, at, peer.user, { marks: { q1: "wrong", q2: "wrong" } })
    expect(await grades()).toMatchObject([
      { mark: 10, question_points: { q1: 10, q2: 0 }, comment: "Bonne copie" },
      { mark: 0, question_points: { q1: 0, q2: 0 } },
    ])
    const seen = (await read(teacher, at)).json
    expect(seen.canPublish).toBe(false)
    expect(seen.copies.find((copy) => copy.studentPublicId === student.user.public_id)).toMatchObject({
      points: { q1: 10, q2: 0 },
      mark: 10,
    })
    expect(ranks(seen)).toEqual([
      [1, "Awa Koné", 10],
      [2, "Zanzibar Zorrino", 0],
    ])

    const mine = await read(student, at)
    expect(mine.json).toMatchObject({ key: { kind: "manual" }, canGrade: false })
    expect(mine.json.copies.find(({ own }) => own)).toMatchObject({ mark: 10, comment: "Bonne copie" })
    expect(ranks(mine.json)).toEqual([
      [1, "Toi", 10],
      [2, "Zanzibar Z.", 0],
    ])
    expect(mine.text).not.toContain("Zorrino")
    const theirs = await read(peer, at)
    expect(theirs.json.copies.find(({ own }) => own)).toMatchObject({ mark: 0 })
    expect(theirs.text).not.toContain("Bonne copie")
  })

  test("un élève ne publie ni ne note", async () => {
    const { student, peer, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends))
    expect((await publish(student, path(held), { q1: "x" })).status).toBe(404)
    expect((await mark(student, path(held), peer.user, { marks: { q1: "correct" } })).status).toBe(404)
    expect([await keys(), await grades()]).toEqual([[], []])
  })

  test("un corrigé vide, trop long ou d'une question inconnue est refusé", async () => {
    const { teacher, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends))
    for (const entries of [{}, undefined, { q1: "  " }, { q1: "x".repeat(2001) }, { q9: "inconnue" }])
      expect((await publish(teacher, path(held), entries)).json).toEqual({
        redirect: `${page(path(held))}/resultats`,
        flash: { kind: "alert", message: "Le corrigé n’a pas pu être publié. Vérifie le texte." },
      })
    expect(await keys()).toEqual([])
  })

  test("une appréciation trop longue, un verdict inconnu ou des notes qui ne sont pas un objet sont refusés", async () => {
    const { student, teacher, ends, session, path } = await setup()
    const held = await session()
    await grade(held, student.user, teacher.user, 20, { q1: 20 })
    travelTo(later(ends))
    for (const body of [
      { marks: "foo", comment: "x" },
      { marks: ["x"], comment: "x" },
      { marks: "", comment: "x" },
      { marks: { q1: "20" } },
      { marks: { q9: "correct" } },
      { marks: { q1: "" }, comment: "" },
      { comment: "x".repeat(1001) },
      {},
    ])
      expect((await mark(teacher, path(held), student.user, body)).json.flash).toEqual({ kind: "alert", message: GRADE_REFUSED })
    expect(await grades()).toMatchObject([{ mark: 20, question_points: { q1: 20 }, comment: null }])
  })

  test("une appréciation sans note s'enregistre, et la copie reste non notée", async () => {
    const { student, teacher, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends))
    await mark(teacher, path(held), student.user, { marks: { q1: "" }, comment: "Revue" })
    expect(await db().selectFrom("study_room_grades").select(["mark", "comment"]).execute()).toEqual([{ mark: null, comment: "Revue" }])
    const own = (await read(student, path(held))).json.copies.find((copy) => copy.own)
    expect(own).toMatchObject({ mark: null, comment: "Revue" })
  })

  test("sujet de leçon à plusieurs formats : un verdict par question corrigée, la réponse rédigée n'a pas de points", async () => {
    const { classroom, student, peer, teacher, ends, path } = await setup()
    const course = await createCourse()
    const exercise = await lessonWide(course, { questions: 0 })
    await createQuestion(exercise, "single_choice", ["Juste", "Faux"], { right: 1, explanation: "Parce que" })
    await createQuestion(exercise, "fill_blank", ["Yamoussoukro"], { content: "La capitale est ___" })
    await createQuestion(exercise, "written", [])
    const held = await heldOn(classroom, teacher.user, course, exercise, ends)
    await takePart(held, student.user, { q1: "o1", q2: ["yamoussoukro"], q3: "rédigé" })
    await takePart(held, peer.user, { q1: "o2", q2: ["Abidjan"] })
    travelTo(later(ends))
    const { key, scale, copies, ranking } = (await read(student, path(held))).json
    expect(key.entries).toMatchObject({ q1: { text: "Juste", explanation: "Parce que" }, q2: { text: "Yamoussoukro" } })
    expect(scale).toEqual({ q1: 10, q2: 10 })
    expect(copies.find(({ own }) => own)).toMatchObject({
      verdicts: { q1: "correct", q2: "correct" },
      points: { q1: 10, q2: 10 },
      mark: 20,
    })
    expect(ranking.at(-1)).toMatchObject({ mark: 0 })
    const theirs = (await read(peer, path(held))).json.copies.find(({ own }) => own)
    expect(theirs?.verdicts).toMatchObject({ q1: "wrong", q2: "wrong" })
  })

  test("on ne note ni un élève absent de la séance, ni un inconnu", async () => {
    const { absent, teacher, ends, session, path } = await setup()
    const held = await session()
    travelTo(later(ends))
    expect((await mark(teacher, path(held), absent.user, { marks: { q1: "correct" } })).status).toBe(404)
    expect((await teacher.patch(`${path(held)}/notes/inconnu`, { marks: { q1: "correct" } })).status).toBe(404)
    expect(await grades()).toEqual([])
  })

  test("une appréciation seule ne touche pas les notes déjà données, sujet libre ou leçon", async () => {
    const { classroom, student, teacher, ends, session, path } = await setup()
    const held = await session(2)
    const fromLesson = await lessonSession(classroom, teacher.user, student.user, ends)
    for (const each of [held, fromLesson]) await grade(each, student.user, teacher.user, 14)
    travelTo(later(ends))
    for (const [each, body] of [
      [held, { comment: "Seulement un mot" }],
      [held, { marks: { q1: "", q2: "" }, comment: "Toujours un mot" }],
      [fromLesson, { comment: "Revois la leçon" }],
    ] as const)
      expect((await mark(teacher, path(each), student.user, body)).json).toMatchObject({
        redirect: `${page(path(each))}/resultats`,
        flash: { kind: "notice", message: "Note enregistrée." },
      })
    expect(await grades()).toMatchObject([
      { mark: 14, question_points: {}, comment: "Toujours un mot" },
      { mark: 14, comment: "Revois la leçon" },
    ])
  })

  test("sujet de leçon : corrigé automatique ; noter ou publier à la main est refusé, une ancienne note est ignorée", async () => {
    const { classroom, student, peer, teacher, ends, path } = await setup()
    const held = await lessonSession(classroom, teacher.user, student.user, ends)
    await takePart(held, peer.user, { q1: "o2" })
    await grade(held, student.user, teacher.user, 14, {}, "Ancienne note")
    travelTo(later(ends))
    const { json } = await read(teacher, path(held))
    expect(json).toMatchObject({ key: { kind: "automatic", entries: { q1: { text: "Juste" } } }, canPublish: false, canGrade: true })
    expect(json.copies.map(({ verdicts, points, mark }) => [verdicts.q1, points.q1, mark])).toEqual(
      expect.arrayContaining([
        ["correct", 20, 20],
        ["wrong", 0, 0],
      ]),
    )
    expect(ranks(json)[0]).toEqual([1, "Awa Koné", 20])
    expect((await publish(teacher, path(held), { q1: "x" })).status).toBe(404)
    expect((await mark(teacher, path(held), student.user, { marks: { q1: "correct" } })).json.flash).toEqual({
      kind: "alert",
      message: GRADE_REFUSED,
    })
    const mine = (await read(student, path(held))).json
    expect(mine.copies.find(({ own }) => own)).toMatchObject({ mark: 20, comment: "Ancienne note" })
  })
})

describe("le classement", () => {
  test("la meilleure note d'abord, un rang partagé pour une même note, les copies non notées à la fin", async () => {
    const { classroom, student, peer, teacher, ends, session, path } = await setup()
    const held = await session()
    const third = await studentIn(classroom, { first_name: "Quetzal", last_name: "Bamba" })
    await takePart(held, third.user, { q1: "troisième copie" })
    for (const { user } of [student, peer]) await grade(held, user, teacher.user, 20, { q1: 20 })
    travelTo(later(ends))
    expect(ranks((await read(student, path(held))).json)).toEqual([
      [1, "Toi", 20],
      [1, "Zanzibar Z.", 20],
      [null, "Quetzal B.", null],
    ])
  })

  test("un absent lit le classement et s'y voit à zéro ; un participant retiré n'y est plus", async () => {
    const { student, peer, absent, teacher, ends, session, path } = await setup()
    const held = await session()
    await grade(held, student.user, teacher.user, 20, { q1: 20 })
    await removed(held, peer.user, teacher.user)
    travelTo(later(ends))
    const { json, text } = await read(absent, path(held))
    expect([ranks(json), json.copies]).toEqual([
      [
        [1, "Awa K.", 20],
        [2, "Toi", 0],
      ],
      [],
    ])
    expect(text).not.toMatch(/Zanzibar|ma copie/)
    expect((await read(student, path(held))).json.ranking).toHaveLength(1)
  })

  test("salle privée : l'absent est à zéro et les noms des autres sont raccourcis", async () => {
    const { student, peer, absent, ends, path, roomOf } = await setup()
    const { room, session: held } = await roomOf(peer.user, absent.user)
    for (const { user } of [student, peer]) await takePart(held, user, { q1: "secret-abc" })
    await grade(held, peer.user, student.user, 20, { q1: 20 })
    travelTo(later(ends))
    const { json, text } = await read(absent, path(held, room, "privees"))
    expect(ranks(json)).toEqual([
      [1, "Zanzibar Z.", 20],
      [2, "Toi", 0],
      [null, "Awa K.", null],
    ])
    expect(text).not.toMatch(/Zorrino|secret-abc/)
  })

  test("deux homonymes se distinguent par un numéro, sans dévoiler leur nom", async () => {
    const { classroom, student, ends, session, path } = await setup()
    const held = await session()
    for (const [first_name, last_name] of [
      ["Bintou", "Diallo"],
      ["Bintou", "Doumbia"],
      ["Fatou", "Bamba"],
      ["Fatou", "Bamba"],
    ] as const) {
      const { user } = await studentIn(null, { first_name, last_name })
      await joinClassroom(classroom, user)
      await takePart(held, user, { q1: "x" })
    }
    travelTo(later(ends))
    const { json, text } = await read(student, path(held))
    expect(json.ranking.map(({ name }) => name)).toEqual(expect.arrayContaining(["Bintou D. 1", "Bintou D. 2", "Fatou B. 1", "Fatou B. 2"]))
    expect(text).not.toMatch(/Diallo|Doumbia|Bamba/)
  })
})

/** Une question à choix tirée d'une leçon : « Juste » est la première proposition. */
async function lessonSession(classroom: { id: number }, teacher: User, student: User, ends: Date) {
  const course = await createCourse()
  const exercise = await lessonWide(course, { questions: 0 })
  await createQuestion(exercise, "single_choice", ["Juste", "Faux"], { right: 1 })
  const held = await heldOn(classroom, teacher, course, exercise, ends)
  await takePart(held, student, { q1: "o1" })
  return held
}
const heldOn = (classroom: { id: number }, teacher: User, course: { id: number }, exercise: { public_id: string }, ends: Date) =>
  sessionEnding(ends, {
    classroom_id: classroom.id,
    organizer_id: teacher.id,
    title: "Depuis la leçon",
    course_id: course.id,
    sheet_key: "sujet-1",
    exercise_public_ids: [exercise.public_id],
    custom_questions: jsonb([]),
  })
