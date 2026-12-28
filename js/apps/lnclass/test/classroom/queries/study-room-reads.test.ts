import { create } from "@lnclass/db/testing"
import { describe, expect } from "vitest"
import { StudyRoomAccessQuery } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import { StudyRoomLessonSourceQuery } from "#server/infrastructure/classroom/queries/study-room-lesson-source-query.ts"
import { StudyRoomPilotQuery } from "#server/infrastructure/classroom/queries/study-room-pilot-query.ts"
import { StudyRoomPostDetailsQuery } from "#server/infrastructure/classroom/queries/study-room-post-details-query.ts"
import { StudyRoomPreviewsQuery } from "#server/infrastructure/classroom/queries/study-room-previews-query.ts"
import { StudyRoomSubjectBuilder } from "#server/infrastructure/classroom/queries/study-room-subject-builder.ts"
import { queriesOf, update } from "../../assessment/queries/support.ts"
import {
  createClassroom,
  createEssential,
  createLevel,
  createQuestion,
  createSeries,
  createStudent,
  defined,
  exerciseOf,
  lessonWide,
} from "../../catalog/queries/support.ts"
import { actorOf, ago, createCourse, databaseAt, join, teacherOf, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

type Id = { id: number }
const later = (hours: number) => ago(0, -hours)

async function privateRoom() {
  const owner = await createStudent()
  return { owner, room: await create("private_study_rooms", { owner_id: owner.id, name: "Maths" }) }
}
const invitation = (room: Id, given: { role?: string; activated_at?: Date | null; expires_at?: Date; revoked_at?: Date } = {}) =>
  create("private_study_room_invitations", {
    private_study_room_id: room.id,
    role: "teacher",
    guest_name: given.role === "student" ? null : "Mme Durand",
    expires_at: later(24),
    activated_at: new Date(),
    ...given,
  })

describe("StudyRoomAccessQuery : les droits de la salle (ADR-0153)", () => {
  const query = new StudyRoomAccessQuery()
  const at = new Date("2026-10-15T12:00:00Z")

  test("une salle officielle s'ouvre à son enseignant, modérateur et annonceur ; à son élève, sans ces droits", async () => {
    const classroom = await createClassroom({ study_room_pilot: true })
    const teacher = await teacherOf({ school: { id: classroom.school_id }, classrooms: [classroom] })
    const pupil = await createStudent()
    await join(classroom.id, pupil.id)
    const call = (actor: ReturnType<typeof actorOf>) => query.call({ kind: "classe", publicId: classroom.public_id, actor, at })

    const access = defined(await call(actorOf(teacher, "teacher", classroom.school_id)))
    expect([access.moderator, access.announce, access.isStudent, access.isOfficial]).toEqual([true, true, false, true])
    expect(access.scope).toEqual({ classroom_id: classroom.id })
    const own = defined(await call(actorOf(pupil)))
    expect([own.moderator, own.announce, own.isStudent]).toEqual([false, false, true])
    expect(own.attribution({ account: "author_id", invitation: "author_invitation_id" })).toEqual({
      author_id: pupil.id,
      author_invitation_id: null,
    })
    expect(await call(actorOf(await createStudent()))).toBeNull()
  })

  test("une salle privée s'ouvre à son propriétaire et refuse un inconnu", async () => {
    const { owner, room } = await privateRoom()
    const call = (user: Id) => query.call({ kind: "privees", publicId: room.public_id, actor: actorOf(user), at })

    const access = defined(await call(owner))
    expect([access.moderator, access.isOfficial, access.announce]).toEqual([true, false, false])
    expect(access.scope).toEqual({ private_study_room_id: room.id })
    expect(await call(await createStudent())).toBeNull()
  })

  test("un enseignant invité activé entre sans compte", async () => {
    const { room } = await privateRoom()
    const guest = await invitation(room)
    const access = defined(await query.call({ kind: "invite", publicId: room.public_id, actor: null, guestKey: guest.public_id, at }))

    expect([access.guest, access.actor, access.moderator, access.announce]).toEqual([guest, null, false, false])
    expect(access.attribution({ account: "a", invitation: "i" })).toEqual({ a: null, i: guest.id })
  })

  test("un invité est refusé sans clé, pour une salle inconnue, ou une invitation inactive, d'élève, expirée ou révoquée", async () => {
    const { room } = await privateRoom()
    const call = (guestKey: string | null, publicId = room.public_id) => query.call({ kind: "invite", publicId, actor: null, guestKey, at })

    expect(await call(null)).toBeNull()
    expect(await call(" ")).toBeNull()
    expect(await call((await invitation(room)).public_id, "inconnue")).toBeNull()
    for (const given of [{ activated_at: null }, { role: "student" }, { expires_at: at }, { revoked_at: at }])
      expect(await call((await invitation(room, given)).public_id), JSON.stringify(given)).toBeNull()
  })

  test("une nature inconnue n'ouvre rien", async () => {
    const { owner, room } = await privateRoom()
    expect(await query.call({ kind: "autre", publicId: room.public_id, actor: actorOf(owner), at })).toBeNull()
  })

  test("sessions et posts ne lisent que la salle ouverte", async () => {
    const { owner, room } = await privateRoom()
    const own = await create("study_room_posts", { private_study_room_id: room.id, author_id: owner.id })
    await create("study_room_posts")
    const session = await create("study_room_sessions", { private_study_room_id: room.id, organizer_id: owner.id })
    await create("study_room_sessions")
    const access = defined(await query.call({ kind: "privees", publicId: room.public_id, actor: actorOf(owner), at }))

    expect(await access.posts().select("id").execute()).toEqual([{ id: own.id }])
    expect(await access.sessions().select("id").execute()).toEqual([{ id: session.id }])
  })
})

describe("StudyRoomPilotQuery : les classes du pilote", () => {
  const names = async (actor: ReturnType<typeof actorOf> | null) =>
    (await new StudyRoomPilotQuery().call({ actor }).orderBy("classrooms.id").execute()).map(({ name }) => name)

  test("par la classe ou par son niveau ; l'enseignant dans l'établissement courant, l'élève tant qu'il est présent", async () => {
    const school = await create("schools")
    const pilotLevel = await create("levels", { study_room_pilot: true })
    const byClass = await createClassroom({ school_id: school.id, name: "Classe pilote", study_room_pilot: true })
    const byLevel = await createClassroom({ school_id: school.id, name: "Niveau pilote", level_id: pilotLevel.id })
    const out = await createClassroom({ school_id: school.id, name: "Hors pilote" })
    const archived = await createClassroom({ school_id: school.id, study_room_pilot: true, status: "archived" })
    const lastYear = await createClassroom({ school_id: school.id, study_room_pilot: true, school_year: "2025-2026" })
    const closed = await create("schools", { status: "inactive" })
    const elsewhere = await createClassroom({ school_id: closed.id, study_room_pilot: true })
    const classrooms = [byClass, byLevel, out, archived, lastYear, elsewhere]
    const teacher = await teacherOf({ school, classrooms })
    const pupil = await createStudent()
    for (const classroom of classrooms) await join(classroom.id, pupil.id, classroom === byLevel ? { left_at: new Date() } : {})

    expect(await names(actorOf(teacher, "teacher", school.id))).toEqual(["Classe pilote", "Niveau pilote"])
    expect(await names(actorOf(teacher, "teacher", closed.id))).toEqual([])
    expect(await names(actorOf(teacher, "teacher"))).toEqual([])
    expect(await names(actorOf(pupil))).toEqual(["Classe pilote"])
    expect(await names(actorOf(pupil, "team"))).toEqual([])
    expect(await names(null)).toEqual([])
  })
})

describe("StudyRoomPostDetailsQuery et StudyRoomPreviewsQuery", () => {
  test("le nom et le rôle de l'auteur, celui de l'invité ; un message cité masqué ne nomme personne", async () => {
    const { owner, room } = await privateRoom()
    const guest = await invitation(room)
    const session = await create("study_room_sessions", { private_study_room_id: room.id, organizer_id: owner.id })
    const post = (given: object) => create("study_room_posts", { private_study_room_id: room.id, ...given })
    const byGuest = await post({ author_invitation_id: guest.id, study_room_session_id: session.id })
    const hidden = await post({ author_id: owner.id, hidden_at: new Date(), hidden_by_id: owner.id })
    const replies = [
      await post({ author_id: owner.id, reply_to_id: byGuest.id }),
      await post({ author_id: owner.id, reply_to_id: hidden.id }),
    ]

    const found = await new StudyRoomPostDetailsQuery().call([byGuest, ...replies])
    expect(found.map(({ authorName, authorRole }) => [authorName, authorRole])).toEqual([
      ["Mme Durand", null],
      ["Awa Koné", "student"],
      ["Awa Koné", "student"],
    ])
    expect(found.map(({ replyTo }) => replyTo && [replyTo.id, replyTo.authorName])).toEqual([
      null,
      [byGuest.id, "Mme Durand"],
      [hidden.id, null],
    ])
    expect(found[0]).toMatchObject({ session: { id: session.id }, classroom: null, privateStudyRoom: null })

    const [moderated] = await new StudyRoomPostDetailsQuery().call([byGuest], { moderation: true })
    expect(moderated).toMatchObject({ session: null, replyTo: null, privateStudyRoom: { id: room.id } })
  })

  test("chaque salle : son dernier message visible et sa prochaine séance ; une requête par nature", async () => {
    const query = new StudyRoomPreviewsQuery()
    const { owner, room } = await privateRoom()
    const [classroom, quiet] = [await createClassroom(), await createClassroom()]
    const post = (given: object) => create("study_room_posts", { author_id: owner.id, ...given })
    await post({ classroom_id: classroom.id })
    const last = await post({ classroom_id: classroom.id })
    await post({ classroom_id: classroom.id, hidden_at: new Date(), hidden_by_id: owner.id })
    const own = await post({ private_study_room_id: room.id })
    const planned = (starts: number, ends: number) =>
      create("study_room_sessions", { classroom_id: classroom.id, starts_at: later(starts), ends_at: later(ends) })
    await planned(-3, 0)
    await planned(5, 6)
    const next = await planned(1, 2)
    const call = () => query.call({ classrooms: [classroom, quiet], privateRooms: [room] })

    const found = await call()
    const ids = (kind: "classe" | "privees", { id }: Id) => {
      const preview = defined(found.get(StudyRoomPreviewsQuery.key(kind, id)))
      return [preview.post?.id ?? null, preview.session?.id ?? null]
    }
    expect([ids("classe", classroom), ids("classe", quiet), ids("privees", room)]).toEqual([
      [last.id, next.id],
      [null, null],
      [own.id, null],
    ])
    const { statements } = await queriesOf(call)
    for (let index = 0; index < 3; index++) await post({ classroom_id: classroom.id })
    expect((await queriesOf(call)).statements).toHaveLength(statements.length)
    expect(await query.call({ classrooms: [], privateRooms: [] })).toEqual(new Map())
  })

  test("memberCount : les élèves présents d'une classe ; les membres actifs d'une salle privée et son propriétaire", async () => {
    const query = new StudyRoomPreviewsQuery()
    const access = new StudyRoomAccessQuery()
    const { owner, room } = await privateRoom()
    for (const revoked_at of [null, null, new Date()])
      await create("private_study_room_memberships", { private_study_room_id: room.id, student_id: (await createStudent()).id, revoked_at })
    const classroom = await createClassroom({ study_room_pilot: true })
    const [pupil, gone] = [await createStudent(), await createStudent()]
    await join(classroom.id, pupil.id)
    await join(classroom.id, gone.id, { left_at: new Date() })

    const at = new Date()
    const own = await access.call({ kind: "privees", publicId: room.public_id, actor: actorOf(owner), at })
    const official = await access.call({ kind: "classe", publicId: classroom.public_id, actor: actorOf(pupil), at })
    expect([await query.memberCount(defined(own)), await query.memberCount(defined(official))]).toEqual([3, 1])
  })
})

describe("StudyRoomLessonSourceQuery", () => {
  test("la feuille d'une leçon publiée du niveau et de la série de la classe ; un seul exercice si on le nomme", async () => {
    const level = await createLevel("Tle")
    const [seriesD, seriesA] = [await createSeries("D"), await createSeries("A")]
    const course = await createCourse({ level, series: seriesD, name: "Limites" })
    const essential = await createEssential(course, { name: "Limite finie" })
    const [first, second] = [await exerciseOf(essential), await exerciseOf(essential)]
    const classroom = await createClassroom({ level_id: level.id, series_id: seriesD.id, study_room_pilot: true })
    const teacher = await teacherOf({
      school: { id: classroom.school_id },
      materials: [{ id: course.material_id }],
      classrooms: [classroom],
    })
    const input = {
      classroom,
      courseSlug: course.slug,
      sheetKey: `notion-${essential.slug}`,
      exercisePublicId: null as string | null,
      actor: actorOf(teacher, "teacher", classroom.school_id),
    }
    const call = async (
      given: Partial<Omit<typeof input, "classroom"> & { classroom: { level_id: number; series_id: number | null } }> = {},
    ) => (await new StudyRoomLessonSourceQuery().call({ ...input, ...given }))?.exercisePublicIds

    expect(await call()).toEqual([first.public_id, second.public_id])
    expect(await call({ exercisePublicId: "" })).toEqual([first.public_id, second.public_id])
    expect(await call({ exercisePublicId: second.public_id })).toEqual([second.public_id])
    expect(await call({ exercisePublicId: "inconnu" })).toBeUndefined()
    expect(await call({ sheetKey: "notion-inconnue" })).toBeUndefined()
    expect(await call({ classroom: { level_id: level.id, series_id: seriesA.id } })).toBeUndefined()
    expect(await call({ classroom: await createClassroom() })).toBeUndefined()
    await update("courses", course.id, { status: "draft", published_at: null })
    expect(await call()).toBeUndefined()
  })
})

describe("StudyRoomSubjectBuilder", () => {
  const build = (session: { id?: number; course_id: number | null; exercise_public_ids?: string[]; custom_questions?: unknown }) =>
    new StudyRoomSubjectBuilder().call({ id: 1, exercise_public_ids: [], custom_questions: [], ...session })

  test("un tri mélangé ne vient jamais dans l'ordre de la correction, quelle que soit la séance", async () => {
    const course = await createCourse()
    const exercise = await lessonWide(course, { questions: 0 })
    await createQuestion(exercise, "ordering", ["premier", "deuxième", "troisième"])

    const orders = []
    for (let id = 1; id <= 60; id++) {
      const { corrections } = await build({ id, course_id: course.id, exercise_public_ids: [exercise.public_id] })
      orders.push(String(corrections.q1?.order))
    }
    expect(orders).not.toContain("o1,o2,o3")
    expect(new Set(orders).size).toBeGreaterThan(1)
  })

  test("chaque type de question : ce qui se rend, et sa correction à part ; dans l'ordre choisi des exercices publiés", async () => {
    const course = await createCourse()
    const first = await lessonWide(course, { title: "Un", statement: "On donne AB.", questions: 0 })
    const second = await lessonWide(course, { title: "Deux", questions: 0 })
    const draft = await lessonWide(course, { status: "draft" })
    const foreign = await lessonWide(await createCourse())
    await createQuestion(first, "multiple_correct_2", ["a", "b", "c"], { right: 2, content: "Lesquels ?", explanation: "Parce que." })
    await createQuestion(first, "numeric", ["6"], { unit: "cm", numeric_tolerance: 0.5 })
    await createQuestion(first, "fill_blank", ["rouge"])
    await createQuestion(first, "select", ["oui", "non"], { right: 1 })
    await createQuestion(first, "matching", [
      ["un", "1"],
      ["deux", "2"],
    ])
    await createQuestion(second, "single_choice", ["x", "y"], { right: 1 })

    const ids = [second, draft, foreign, first].map(({ public_id }) => public_id)
    const { questions, corrections } = await build({ course_id: course.id, exercise_public_ids: ids })

    expect(questions.map(({ key, type, input, exercise, statement }) => [key, type, input, exercise, statement])).toEqual([
      ["q1", "single_choice", "choice_one", "Deux", undefined],
      ["q2", "multiple_correct_2", "choice_many", "Un", "On donne AB."],
      ["q3", "numeric", "blanks_text", undefined, undefined],
      ["q4", "fill_blank", "blanks_text", undefined, undefined],
      ["q5", "select", "blanks_select", undefined, undefined],
      ["q6", "matching", "match", undefined, undefined],
    ])
    expect(questions[1]).toMatchObject({
      prompt: "Lesquels ?",
      points: 1,
      pick: 2,
      options: [{ id: "o1", text: "a" }, { id: "o2" }, { id: "o3" }],
    })
    expect(questions[2]).toMatchObject({ blanks: 1, unit: "cm" })
    expect(questions[4]).toMatchObject({
      blanks: 1,
      blank_options: [
        [
          { id: "o1", text: "oui" },
          { id: "o2", text: "non" },
        ],
      ],
    })
    // Deux paires : le mélange ne peut être que l'échange.
    expect(questions[5]).toMatchObject({
      choices: [
        { id: "r1", text: "2" },
        { id: "r2", text: "1" },
      ],
    })
    expect(corrections).toEqual({
      q1: { correct: ["o1"], explanation: "" },
      q2: { correct: ["o1", "o2"], explanation: "Parce que." },
      q3: { values: ["6"], tolerance: 0.5, explanation: "" },
      q4: { accepted: [["rouge"]], explanation: "" },
      q5: { correct: ["o1"], explanation: "" },
      q6: { pairs: { l1: "r2", l2: "r1" }, explanation: "" },
    })
  })

  test("un sujet libre : une réponse rédigée, sauf « Vrai ou faux » ; aucune correction", async () => {
    const custom_questions = [
      { type: "true_false", prompt: "Vrai ?", details: null },
      { type: "written", prompt: "Raconte.", details: "10 lignes" },
    ]
    expect(await build({ course_id: null, custom_questions })).toEqual({
      questions: [
        {
          key: "q1",
          type: "true_false",
          input: "choice_one",
          prompt: "Vrai ?",
          details: null,
          options: [
            { id: "o1", text: "Vrai" },
            { id: "o2", text: "Faux" },
          ],
        },
        { key: "q2", type: "written", input: "long_text", prompt: "Raconte.", details: "10 lignes" },
      ],
      corrections: { q1: {}, q2: {} },
    })
  })
})
