import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import pg from "pg"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { HomeHistoryModel, HomeNextStep, StudentHomeModel } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#server/api/classroom/student-homes.routes.ts"
import { StudentHomeQuery } from "#server/infrastructure/classroom/queries/student-home-query.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { gap, leave, queriesOf, session, update } from "../../../assessment/queries/support.ts"
import { createCourse, createLevel } from "../../../catalog/queries/support.ts"
import { ago, assign, clock, createMaterial, day, HOUR } from "../../../classroom/queries/reads-support.ts"
import { dismiss, message, schoolAdmin, teacher, teamMember } from "../../../communication/queries/support.ts"
import { type Client, clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { ayaInClass, studentOfArchivedClass } from "./student-support.ts"

withDatabase()
testApp(studentHomes)
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const HOME = "/api/students"
const HISTORY = `${HOME}/recent-activity`
const REMOVED = "Tu ne fais plus partie de cette classe. Choisis ta classe."

const read = async (client: Client) => (await client.get<StudentHomeModel>(HOME)).json
const history = async (client: Client) => (await client.get<HomeHistoryModel>(HISTORY)).json
async function homeOf(client: Client) {
  const { home } = await read(client)
  if (!home) throw new Error("accueil sans classe")
  return home
}
const remove = async (studentId: number, at: Date) =>
  db()
    .updateTable("classroom_students")
    .set({ left_at: at, removed_at: at, removed_by_id: (await create("users")).id })
    .where("student_id", "=", studentId)
    .execute()
const comeBack = (studentId: number) =>
  db()
    .updateTable("classroom_students")
    .set({ left_at: null, removed_at: null, removed_by_id: null })
    .where("student_id", "=", studentId)
    .execute()
/** L'offre d'après la bêta, le temps du travail. */
async function afterBeta(offer: { FREE_DAYS?: number }, work: () => Promise<void>): Promise<void> {
  const original = { BETA_ENDS_ON: Offer.BETA_ENDS_ON, FREE_DAYS: Offer.FREE_DAYS }
  Object.assign(Offer, { BETA_ENDS_ON: "2026-01-01", ...offer })
  try {
    await work()
  } finally {
    Object.assign(Offer, original)
  }
}

describe("GET /students", () => {
  it(
    "les droits : l'élève seul, ici comme sur ses dernières copies",
    inRollback(async () => {
      const rights = { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 }
      await expectRights(`GET ${HOME}`, rights)
      await expectRights(`GET ${HISTORY}`, rights)
    }),
  )

  it(
    "l'accueil entier : la classe, la carte, les matières, « À faire » ; aucun camarade, aucun code, aucun identifiant interne",
    inRollback(async () => {
      const { client, classroom, assigned, exercise, completed, pupil } = await ayaInClass()
      await pupil({ first_name: "Koffi", last_name: "Yapo" })
      const first = await assigned("Méiose, les étapes", { due_on: day(2) })
      const second = await assigned("Mitose", { due_on: day(3) })
      await completed(await exercise("Réussi"), 80)

      const { status, json, text, headers } = await client.get<StudentHomeModel>(HOME)
      expect(status).toBe(200)
      expect(json).toEqual({
        today: day(0),
        access: { status: "beta", daysLeft: null },
        announcements: { cards: [], anyReadable: false },
        subjects: [{ slug: "svt", name: "SVT", late: false }],
        home: {
          classroomName: "Tle D 1",
          schoolName: "Lycée Classique",
          schoolLabel: "Lycée Classique",
          daysWorked: 1,
          activated: true,
          nextStep: {
            state: "due",
            exercise: {
              publicId: first.public_id,
              title: "Méiose, les étapes",
              materialName: "SVT",
              startedSessionPublicId: null,
              dueOn: day(2),
              questionCount: 2,
              answeredCount: 0,
            },
            assigner: { gender: expect.any(String), lastName: expect.any(String) },
            otherLateCount: 0,
            recommended: null,
            review: null,
            doneCount: 0,
            totalCount: 2,
          },
          toDo: [{ publicId: second.public_id, title: "Mitose", materialName: "SVT", dueOn: day(3) }],
          teacherSignupUrl: "http://localhost/teacher-signup",
        },
        withoutClassroom: null,
      })
      expect(text).not.toMatch(/Koffi|Yapo/)
      for (const secret of [classroom.link_token, classroom.join_code]) if (secret) expect(text).not.toContain(secret)
      expect(headers.get("Cache-Control")).toMatch(/private|no-store/)
      expect(headers.get("Cache-Control")).not.toMatch(/public/)
    }),
  )

  it(
    "le sigle de l'établissement passe devant son nom ; un enseignant dans la classe : plus d'invitation",
    inRollback(async () => {
      const { client, school, classroom } = await ayaInClass()
      await update("schools", school.id, { sigle: "CM1T" })
      await teacher({ school, classrooms: [classroom] })
      expect(await homeOf(client)).toMatchObject({ schoolName: "Lycée Classique", schoolLabel: "CM1T", teacherSignupUrl: null })
    }),
  )

  it(
    "les matières du niveau, huit au plus ; un point pour un devoir en retard, plus une fois fait",
    inRollback(async () => {
      const { client, level, assigned, completed } = await ayaInClass()
      await createCourse({ material: await createMaterial("Mathématiques"), level })
      await createCourse({ material: await createMaterial("Français"), level: await createLevel("6e") })
      await createCourse({ material: await createMaterial("Philosophie"), level, status: "draft" })
      const late = await assigned("En retard", { due_on: day(-2), assigned_at: ago(4) })
      const subjects = async () => (await read(client)).subjects.map(({ slug, late }) => [slug, late])
      expect(await subjects()).toEqual([
        ["mathematiques", false],
        ["svt", true],
      ])
      await completed(late, 80)
      expect(await subjects()).toContainEqual(["svt", false])

      for (let count = 0; count < 8; count += 1) await createCourse({ material: await createMaterial(), level })
      expect(await subjects()).toHaveLength(8)
    }),
  )

  it(
    "« À faire » : les autres devoirs ouverts, par échéance ; ni celui de la carte, ni le terminé",
    inRollback(async () => {
      const { client, assigned, completed } = await ayaInClass()
      for (const [title, days] of [
        ["Trois", 3],
        ["Un", 1],
        ["Deux", 2],
      ] as const)
        await assigned(title, { due_on: day(days) })
      await completed(await assigned("Fait", { due_on: day(1) }), 80)
      const home = await homeOf(client)
      expect(home.nextStep.exercise?.title).toBe("Un")
      expect(home.toDo.map(({ title }) => title)).toEqual(["Deux", "Trois"])
    }),
  )

  type World = Awaited<ReturnType<typeof ayaInClass>>
  const steps: [title: string, given: (world: World) => Promise<unknown>, expected: (world: World) => unknown][] = [
    [
      "en retard : le plus ancien, et le nombre des autres",
      async ({ assigned }) => {
        await assigned("Retard ancien", { due_on: day(-2), assigned_at: ago(6) })
        await assigned("Retard récent", { due_on: day(-1) })
        await assigned("Pour samedi", { due_on: day(3) })
      },
      () => ({ state: "late", exercise: { title: "Retard ancien" }, otherLateCount: 1 }),
    ],
    [
      "l'enseignant nommé",
      async ({ assigned }) =>
        assigned("Signé", { due_on: day(2), assigned_by_id: (await teacher({ last_name: "Touré", gender: "male" })).id }),
      () => ({ assigner: { gender: "male", lastName: "Touré" } }),
    ],
    [
      "l'enseignant anonymisé, tu",
      async ({ assigned }) =>
        assigned("Signé", { due_on: day(2), assigned_by_id: (await teacher({ last_name: "Touré", anonymized_at: new Date() })).id }),
      () => ({ exercise: { title: "Signé" }, assigner: null }),
    ],
    [
      "rien d'assigné : l'exercice conseillé",
      ({ exercise }) => exercise("Les étapes de la méiose", { questions: 4 }),
      () => ({ state: "unassigned", exercise: null, recommended: { title: "Les étapes de la méiose", questionCount: 4, dueOn: null } }),
    ],
    ["rien à conseiller", async () => undefined, () => ({ state: "unassigned", exercise: null, recommended: null })],
    [
      "tout est fait, puis le conseillé suivant",
      async ({ assigned, completed, exercise }) => {
        for (const title of ["Fait 1", "Fait 2"]) await completed(await assigned(title, { due_on: day(1) }), 80)
        await exercise("Pour continuer")
      },
      () => ({ state: "all_done", doneCount: 2, totalCount: 2, recommended: { title: "Pour continuer" } }),
    ],
    [
      "une fiche à revoir : ce qui l'ouvre, et rien d'autre",
      async ({ assigned, completed, aya, essential }) => {
        await completed(await assigned("Fait", { due_on: day(1) }), 80)
        await gap(aya.id, essential.id)
      },
      ({ course, essential }) => ({
        state: "review",
        review: { essentialName: "La méiose", essentialSlug: essential.slug, courseSlug: course.slug, materialName: "SVT" },
      }),
    ],
  ]
  it.each(steps)("la carte : %s", (_, given, expected) =>
    inRollback(async () => {
      const world = await ayaInClass()
      await given(world)
      expect((await homeOf(world.client)).nextStep).toMatchObject(expected(world) as Partial<HomeNextStep>)
    })(),
  )

  it(
    "la carte reprend la copie commencée, après la dernière réponse",
    inRollback(async () => {
      const { client, aya, assigned } = await ayaInClass()
      const copy = await session(aya.id, (await assigned("En cours", { due_on: day(2), questions: 5 })).id, { answered_count: 2 })
      for (const { id } of await db()
        .selectFrom("questions")
        .where("exercise_id", "=", copy.exercise_id)
        .orderBy("position")
        .limit(2)
        .select("id")
        .execute())
        await create("question_attempts", { exercise_session_id: copy.id, question_id: id, selected_answer_ids: [1] })
      expect((await homeOf(client)).nextStep.exercise).toMatchObject({ startedSessionPublicId: copy.public_id, answeredCount: 2 })
    }),
  )

  it(
    "la lecture de la carte échoue : l'erreur est rapportée, le reste de l'accueil répond",
    inRollback(async () => {
      const { client, assigned, completed } = await ayaInClass()
      await completed(await assigned("Fait", { due_on: day(1) }), 80)
      const error = new pg.DatabaseError("boom", 4, "error")
      vi.spyOn(StudentHomeQuery.prototype as unknown as { oldestReview(): Promise<unknown> }, "oldestReview").mockRejectedValue(error)
      vi.spyOn(console, "error").mockImplementation(() => undefined)
      const subscriber = { report: vi.fn() }
      errorReporter.subscribe(subscriber)
      const model = await read(client)
      errorReporter.unsubscribe(subscriber)
      expect(subscriber.report.mock.calls.map(([reported]) => reported)).toEqual([error])
      expect(model.home?.nextStep.state).toBe("failed")
      expect(model.subjects.map(({ slug }) => slug)).toEqual(["svt"])
    }),
  )

  it(
    "la série : les jours de la semaine avec une copie rendue, jamais ceux d'un camarade",
    inRollback(async () => {
      clock("2026-12-09T10:00:00Z")
      const { client, exercise, completed, pupil } = await ayaInClass()
      const { id } = await exercise("Méiose")
      const koffi = await pupil()
      await create("exercise_sessions", {
        student_id: koffi.id,
        exercise_id: id,
        status: "completed",
        score_percent: 80,
        completed_at: new Date(),
      })
      await completed({ id }, 80, { completed_at: new Date("2026-12-06T20:00:00Z") })
      expect((await homeOf(client)).daysWorked).toBe(0)
      for (const time of ["07T09", "08T09", "08T18", "09T08"])
        await completed({ id }, 80, { completed_at: new Date(`2026-12-${time}:00:00Z`) })
      expect((await homeOf(client)).daysWorked).toBe(3)
    }),
  )

  it(
    "l'accès : gratuit avec ses jours restants, puis bloqué",
    inRollback(async () => {
      const { client, aya } = await ayaInClass()
      await update("users", aya.id, { created_at: new Date() })
      await afterBeta({}, async () => {
        expect((await read(client)).access).toEqual({ status: "free", daysLeft: Offer.FREE_DAYS })
      })
      await afterBeta({ FREE_DAYS: 0 }, async () => {
        expect((await read(client)).access.status).toBe("blocked")
      })
    }),
  )

  describe("les annonces", () => {
    it(
      "la direction, les enseignants du plus récent, puis l'équipe ; cinq au plus, celles d'autres lecteurs tues",
      inRollback(async () => {
        const { client, school, classroom } = await ayaInClass()
        const [author, team] = [await teacher({ school, classrooms: [classroom] }), await teamMember()]
        await message(await schoolAdmin(school), { title: "Devoirs communs", school_id: school.id, published_at: ago(0, 5) })
        for (const [title, hours] of [
          ["Fiches 1", 3],
          ["Fiches 3", 1],
          ["Fiches 2", 2],
        ] as const)
          await message(author, { title, audience: "classrooms", classrooms: [classroom], published_at: ago(0, hours) })
        await message(team, { title: "Rentrée ancienne", audience: "all", published_at: ago(0, 4) })
        await message(team, { title: "Rentrée numérique", audience: "all", published_at: new Date(Date.now() - HOUR / 2) })
        await message(team, { title: "Pour les enseignants", audience: "teachers" })
        const { cards } = (await read(client)).announcements
        expect(cards.map(({ title }) => title)).toEqual(["Devoirs communs", "Fiches 3", "Fiches 2", "Fiches 1", "Rentrée numérique"])
      }),
    )

    it(
      "une annonce masquée sort du carrousel ; toutes masquées, la section reste",
      inRollback(async () => {
        const { client, aya } = await ayaInClass()
        const team = await teamMember()
        const [first, second] = [
          await message(team, { title: "Rentrée", audience: "all" }),
          await message(team, { title: "Concours", audience: "all" }),
        ]
        await dismiss(first.id, aya.id)
        expect((await read(client)).announcements.cards.map(({ title }) => title)).toEqual(["Concours"])
        await dismiss(second.id, aya.id)
        expect((await read(client)).announcements).toEqual({ cards: [], anyReadable: true })
      }),
    )

    it(
      "ADR-0067 : autant de requêtes avec une annonce qu'avec six",
      inRollback(async () => {
        const { client } = await ayaInClass()
        const team = await teamMember()
        const count = async () => (await queriesOf(() => read(client))).statements.length
        await message(team, { title: "Annonce 0", audience: "all" })
        await count()
        const one = await count()
        for (let index = 1; index < 6; index += 1) await message(team, { title: `Annonce ${index}`, audience: "all" })
        expect(await count()).toBe(one)
      }),
    )
  })

  describe("sans classe active", () => {
    it(
      "retiré : les matières et les annonces de son dernier niveau, ni carte ni classe",
      inRollback(async () => {
        const { client, aya, exercise } = await ayaInClass()
        await exercise("La méiose en bref")
        await message(await teamMember(), { title: "Rentrée", audience: "all" })
        await remove(aya.id, ago(10))
        const { json, text } = await client.get<StudentHomeModel>(HOME)
        expect(json).toMatchObject({
          home: null,
          withoutClassroom: { archived: true, removed: null },
          subjects: [{ slug: "svt", late: false }],
        })
        expect(json.announcements.cards).toHaveLength(1)
        expect(text).not.toContain("La méiose en bref")
      }),
    )

    it.each([
      ["sa classe est archivée : un historique à lire", studentOfArchivedClass, true],
      ["jamais de classe : rien à lire", () => create("users", { role: "student" }), false],
    ])("%s, sans avertissement ni matière", (_, student, archived) =>
      inRollback(async () => {
        const model = await read(await clientFor(await student()))
        expect(model).toMatchObject({ home: null, subjects: [], withoutClassroom: { archived, removed: null } })
      })(),
    )

    it(
      "IL-14 : un retrait de moins de 7 jours est dit une seule fois, et redit après un nouveau retrait",
      inRollback(async () => {
        const { client, aya, pupil } = await ayaInClass()
        const said = async (by = client) => (await read(by)).withoutClassroom?.removed
        await remove(aya.id, ago(0, 1))
        expect([await said(), await said()]).toEqual([REMOVED, null])
        await comeBack(aya.id)
        await remove(aya.id, new Date(Date.now() - 60_000))
        expect(await said()).toBe(REMOVED)

        const old = await pupil()
        await remove(old.id, ago(8))
        expect(await said(await clientFor(old))).toBeNull()
      }),
    )
  })
})

describe("GET /students/recent-activity", () => {
  it(
    "aucune copie, ou une copie abandonnée : rien",
    inRollback(async () => {
      const { client, aya, exercise } = await ayaInClass()
      const nothing = { today: day(0), sessions: [], moreCount: 0 }
      expect(await history(client)).toEqual(nothing)
      await session(aya.id, (await exercise("Méiose")).id, { status: "abandoned" })
      expect(await history(client)).toEqual(nothing)
    }),
  )

  it(
    "une copie rendue : sa note, sa médaille, « Refaire » ; lue aussi sans classe active",
    inRollback(async () => {
      const { client, aya, exercise, completed } = await ayaInClass()
      const row = await exercise("Méiose")
      const copy = await completed(row, 90)
      const sessions = [
        {
          publicId: copy.public_id,
          exercisePublicId: row.public_id,
          exerciseTitle: "Méiose",
          materialName: "SVT",
          materialSlug: "svt",
          scorePercent: 90,
          medal: "gold",
          day: day(0),
          inProgress: false,
          answeredCount: 2,
          questionCount: 2,
          canRedo: true,
        },
      ]
      expect(await history(client)).toEqual({ today: day(0), sessions, moreCount: 0 })
      await leave(aya.id)
      expect((await history(client)).sessions).toEqual(sessions)
    }),
  )

  it(
    "trois lignes ; les autres copies rendues se comptent, pas les copies en cours",
    inRollback(async () => {
      clock("2026-12-09T12:00:00Z")
      const { client, aya, assigned, exercise, completed } = await ayaInClass()
      await assigned("Le devoir", { due_on: day(2) })
      await completed(await exercise("Récent"), 80, { completed_at: ago(0, 1) })
      for (const title of ["En cours 1", "En cours 2"])
        await session(aya.id, (await exercise(title)).id, { started_at: new Date(Date.now() - 600_000) })
      const older = await completed(await exercise("Ancien"), 80, { completed_at: ago(1, 1) })
      const model = await history(client)
      expect([model.sessions.map(({ inProgress }) => inProgress), model.moreCount]).toEqual([[true, true, false], 1])

      await update("exercise_sessions", older.id, { status: "abandoned", score_percent: null, completed_at: null })
      await session(aya.id, (await exercise("En cours 3")).id, { started_at: ago(0, 3) })
      expect((await history(client)).moreCount).toBe(0)
    }),
  )

  it(
    "la médaille de chaque copie ; une copie vide n'en a pas",
    inRollback(async () => {
      const { client, exercise, completed } = await ayaInClass()
      const row = await exercise("Méiose")
      const scores = [
        [70, 1],
        [20, 40],
        [0, 50],
      ] as const
      for (const [score, minutes] of scores)
        await completed(row, score, { blank: score === 0, completed_at: new Date(Date.now() - minutes * 60_000) })
      const { sessions } = await history(client)
      expect(sessions.map(({ scorePercent, medal, canRedo }) => [scorePercent, medal, canRedo])).toEqual([
        [70, "silver", true],
        [20, "bronze", true],
        [0, null, true],
      ])
    }),
  )

  it(
    "la pause : 3 copies en 30 minutes cachent « Refaire » de cet exercice seul, le temps de la pause",
    inRollback(async () => {
      clock("2026-12-09T12:00:00Z")
      const { client, exercise, completed } = await ayaInClass()
      const [paused, other] = [await exercise("En pause"), await exercise("Hors pause")]
      for (const minutes of [3, 2, 1]) await completed(paused, 20, { completed_at: new Date(Date.now() - minutes * 60_000) })
      await completed(other, 20, { completed_at: new Date(Date.now() - 30_000) })
      const redo = async () => (await history(client)).sessions.map(({ exerciseTitle, canRedo }) => [exerciseTitle, canRedo])
      expect(await redo()).toEqual([
        ["Hors pause", true],
        ["En pause", false],
        ["En pause", false],
      ])
      clock("2026-12-09T12:31:00Z")
      expect(await redo()).toEqual([
        ["Hors pause", true],
        ["En pause", true],
        ["En pause", true],
      ])
    }),
  )

  it(
    "les copies récentes de tous les exercices se lisent en une requête",
    inRollback(async () => {
      const { client, exercise, completed } = await ayaInClass()
      for (const title of ["Un", "Deux", "Trois"]) await completed(await exercise(title), 20)
      const { statements } = await queriesOf(() => history(client))
      expect(statements.filter((sql) => /row_number/i.test(sql) && /exercise_sessions/.test(sql))).toHaveLength(1)
    }),
  )

  it.each([
    ["du devoir", true],
    ["conseillée", false],
  ])("la copie %s que la carte reprend sort de l'historique, les autres restent", (_, isAssigned) =>
    inRollback(async () => {
      const { client, aya, classroom, exercise, completed } = await ayaInClass()
      const onCard = await exercise("Dans la carte", { questions: 5 })
      if (isAssigned) await assign(classroom, onCard, { due_on: day(1) })
      await session(aya.id, onCard.id, { answered_count: 1 })
      await completed(await exercise("Terminé"), 30)
      if (isAssigned) await session(aya.id, (await exercise("Autre copie", { questions: 5 })).id, { answered_count: 2 })
      const { sessions } = await history(client)
      expect(
        sessions
          .map(({ exerciseTitle, inProgress, answeredCount, questionCount }) => [exerciseTitle, inProgress, answeredCount, questionCount])
          .sort(),
      ).toEqual([...(isAssigned ? [["Autre copie", true, 2, 5]] : []), ["Terminé", false, 2, 2]])
    })(),
  )

  it(
    "une copie en cours n'offre jamais « Refaire »",
    inRollback(async () => {
      const { client, aya, assigned, exercise } = await ayaInClass()
      await assigned("Le devoir", { due_on: day(2) })
      const copy = await session(aya.id, (await exercise("Mitose", { questions: 5 })).id, { answered_count: 2 })
      expect((await history(client)).sessions).toMatchObject([{ publicId: copy.public_id, inProgress: true, canRedo: false, medal: null }])
    }),
  )
})
