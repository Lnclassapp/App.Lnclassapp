import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import pg from "pg"
import { describe, expect, vi } from "vitest"
import { StudentHomeQuery } from "#server/infrastructure/classroom/queries/student-home-query.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { attempt, badge, done, gap, leave, queriesOf, session, student, update } from "../../assessment/queries/support.ts"
import {
  createClassroom,
  createEssential,
  createLevel,
  createSeries,
  defined,
  exerciseOf,
  lessonWide,
} from "../../catalog/queries/support.ts"
import { ago, assign, clock, createCourse, createMaterial, databaseAt, day, HOUR, join, test } from "./reads-support.ts"

databaseAt("2026-10-15T12:00:00Z")

type Id = { id: number }
type AssignInput = Parameters<typeof assign>[2]

async function setup() {
  const school = await create("schools", { name: "Lycée Classique" })
  const level = await createLevel("Tle")
  const classroom = await createClassroom({ school_id: school.id, level_id: level.id, name: "Tle D 1" })
  const awa = await student(classroom.id)
  const svt = await createMaterial("SVT")
  const course = await createCourse({ material: svt, level, name: "Génétique" })
  const essential = await createEssential(course, { name: "La méiose" })
  const query = new StudentHomeQuery()
  const home = async ({ id }: Id = awa, today?: string) =>
    defined(await new StudentHomeQuery().call({ studentId: id, ...(today ? { today } : {}) }))
  return {
    school,
    level,
    classroom,
    awa,
    svt,
    course,
    essential,
    query,
    home,
    exercise: (title: string, given: Parameters<typeof exerciseOf>[1] = {}) => exerciseOf(essential, { title, ...given }),
    step: async () => (await home()).nextStep,
    titles: async () => (await home()).assignedExercises.map(({ title }) => title),
    /** Un exercice de la fiche, assigné à la classe. */
    assigned: async (title: string, given: AssignInput = {}) => {
      const exercise = await exerciseOf(essential, { title })
      await assign(classroom, exercise, { assigned_at: ago(3), ...given })
      return exercise
    },
  }
}

describe("la classe de l'élève", () => {
  test("l'en-tête de la classe principale et son effectif présent", async () => {
    const { classroom, home } = await setup()
    await student(classroom.id)
    await leave((await student(classroom.id)).id)
    await join(classroom.id, (await student()).id)

    const row = await home()
    expect([row.schoolName, row.levelName, row.classroomName, row.classmatesCount]).toEqual(["Lycée Classique", "Tle", "Tle D 1", 3])
    expect(row).not.toHaveProperty("joinCodeDisplay")
  })

  test("sans classe principale active : null", async () => {
    const { classroom, query } = await setup()
    const left = await student(classroom.id)
    await leave(left.id)
    for (const { id } of [await student(), await student((await createClassroom({ status: "archived" })).id), left])
      expect(await query.call({ studentId: id })).toBeNull()
  })

  test("activeClassroom : la classe principale ouverte et son lien, null une fois quittée", async () => {
    const { classroom, awa, query } = await setup()
    const found = { name: "Tle D 1", schoolName: "Lycée Classique", linkToken: classroom.link_token }
    expect(await query.activeClassroom({ studentId: awa.id })).toEqual(found)
    await leave(awa.id)
    expect(await query.activeClassroom({ studentId: awa.id })).toBeNull()
  })

  test("le sigle de l'établissement, ou rien", async () => {
    const { school, home } = await setup()
    await update("schools", school.id, { sigle: "CM1T" })
    expect((await home()).schoolSigle).toBe("CM1T")
    await update("schools", school.id, { sigle: null })
    expect((await home()).schoolSigle).toBeNull()
  })

  test("un accueil vide", async () => {
    const row = await (await setup()).home()
    expect([row.assignedExercises, row.pendingGaps, row.lateMaterialSlugs]).toEqual([[], [], []])
    expect(row.subjects.map(({ slug }) => slug)).toEqual(["svt"])
  })
})

describe("« À faire » : les exercices assignés", () => {
  test("rien d'un autre niveau : ni exercice, ni session terminée, ni fiche à revoir", async () => {
    const { classroom, awa, essential, exercise, home, query } = await setup()
    const foreign = await createEssential(await createCourse())
    const [other, own] = [await exerciseOf(foreign, { title: "Autre niveau" }), await exercise("Mon niveau")]
    for (const each of [other, own]) await assign(classroom, each)
    await done(awa.id, other.id, 80)
    await done(awa.id, own.id, 60)
    await gap(awa.id, foreign.id)
    await gap(awa.id, essential.id)

    const row = await home()
    const recent = (await query.recentSessions({ studentId: awa.id })).map(({ exerciseTitle }) => exerciseTitle)
    expect(row.assignedExercises.map(({ title }) => title)).toEqual(["Mon niveau"])
    expect(recent).toContain("Mon niveau")
    expect(recent).not.toContain("Autre niveau")
    expect(row.pendingGaps.map(({ essentialSlug }) => essentialSlug)).toEqual([essential.slug])
  })

  test("le nombre de questions, et celles déjà répondues de la session commencée", async () => {
    const { classroom, awa, exercise, home } = await setup()
    const three = await exercise("Trois questions", { questions: 3 })
    await assign(classroom, three, { assigned_at: ago(1) })
    const counts = async () => (await home()).assignedExercises.map((row) => [row.questionCount, row.answeredCount])
    expect(await counts()).toEqual([[3, 0]])

    const copy = await session(awa.id, three.id)
    const questions = await db().selectFrom("questions").where("exercise_id", "=", three.id).orderBy("position").select("id").execute()
    for (const { id } of questions.slice(0, 2)) await attempt(copy, { questionId: id })
    await create("question_attempts", { exercise_session_id: copy.id, question_id: defined(questions[2]).id })
    expect(await counts()).toEqual([[3, 2]])
  })

  test("les exercices assignés directement, le plus récemment assigné d'abord ; leur fiche et leur cours n'assignent rien", async () => {
    const { classroom, level, course, exercise, home } = await setup()
    const direct = await exerciseOf(await createEssential(await createCourse({ level })), { title: "Direct" })
    const older = await exercise("Plus ancien")
    await exercise("Même fiche, non assigné")
    await exerciseOf(await createEssential(course), { title: "Même cours, non assigné" })
    await assign(classroom, older, { assigned_at: ago(2) })
    await assign(classroom, direct, { assigned_at: ago(1) })

    const rows = (await home()).assignedExercises
    expect(rows.map(({ publicId, title }) => [publicId, title])).toEqual([
      [direct.public_id, "Direct"],
      [older.public_id, "Plus ancien"],
    ])
    expect(rows[1]).toMatchObject({ materialName: "SVT", materialCategory: "science", exerciseType: "fixation" })
  })

  test("l'ordre : dû le 8, dû le 12, puis sans échéance ; un exercice commencé reste à sa place", async () => {
    const { awa, assigned, home } = await setup()
    clock("2026-10-06T10:00:00Z")
    await assigned("Sans échéance", { assigned_at: ago(1) })
    await assigned("Dû le 12", { assigned_at: ago(0, 1), due_on: "2026-10-12" })
    const sooner = await assigned("Dû le 8", { assigned_at: ago(4), due_on: "2026-10-08" })
    const copy = await session(awa.id, sooner.id)
    const rows = async () =>
      (await home()).assignedExercises.map((row) => [row.title, row.dueOn, row.startedSessionPublicId, row.completedCount])
    expect(await rows()).toEqual([
      ["Dû le 8", "2026-10-08", copy.public_id, 0],
      ["Dû le 12", "2026-10-12", null, 0],
      ["Sans échéance", null, null, 0],
    ])
  })

  test("un exercice commencé dû le 12 ne passe pas devant un exercice dû le 8", async () => {
    const { awa, assigned, home } = await setup()
    clock("2026-10-06T10:00:00Z")
    const started = await assigned("Dû le 12, commencé", { assigned_at: ago(0, 1), due_on: "2026-10-12" })
    await assigned("Dû le 8, non commencé", { assigned_at: ago(4), due_on: "2026-10-08" })
    const copy = await session(awa.id, started.id)
    expect((await home()).assignedExercises.map((row) => [row.title, row.startedSessionPublicId])).toEqual([
      ["Dû le 8, non commencé", null],
      ["Dû le 12, commencé", copy.public_id],
    ])
  })

  test("à même échéance, ou sans, le plus récemment assigné d'abord", async () => {
    const { assigned, titles } = await setup()
    clock("2026-10-06T10:00:00Z")
    for (const [title, days, due_on] of [
      ["Dû, ancien", 3, "2026-10-08"],
      ["Dû, récent", 1, "2026-10-08"],
      ["Sans, ancien", 3, null],
      ["Sans, récent", 1, null],
    ] as const)
      await assigned(title, { assigned_at: ago(days), due_on })
    expect(await titles()).toEqual(["Dû, récent", "Dû, ancien", "Sans, récent", "Sans, ancien"])
  })

  test("un exercice terminé passe après les autres, même dû avant", async () => {
    const { awa, assigned, home } = await setup()
    clock("2026-10-06T10:00:00Z")
    const finished = await assigned("Terminé, dû hier", { due_on: "2026-10-05" })
    await assigned("Sans échéance", { assigned_at: ago(4) })
    await done(awa.id, finished.id, 70)
    expect((await home()).assignedExercises.map((row) => [row.title, row.completedCount])).toEqual([
      ["Sans échéance", 0],
      ["Terminé, dû hier", 1],
    ])
  })

  test("lateMaterialSlugs : les matières d'un exercice en retard, non terminé et à échéance passée", async () => {
    const { classroom, awa, level, home, assigned } = await setup()
    clock("2026-10-09T10:00:00Z")
    const [late, doneLate, dueToday] = await Promise.all(
      ["Maths", "Français", "Histoire"].map(async (name) => {
        const course = await createCourse({ level, material: await createMaterial(name) })
        return exerciseOf(await createEssential(course))
      }),
    ).then((list) => list.map(defined))
    for (const each of [late, doneLate]) await assign(classroom, defined(each), { assigned_at: ago(5), due_on: "2026-10-08" })
    await assign(classroom, defined(dueToday), { assigned_at: ago(1), due_on: "2026-10-09" })
    await assigned("Sans échéance", { assigned_at: ago(9) })
    await done(awa.id, defined(doneLate).id, 90)
    expect((await home()).lateMaterialSlugs).toEqual(["maths"])
  })

  test("absents : une assignation retirée, un exercice archivé ou brouillon, un parent non publié", async () => {
    const { classroom, level, course, exercise, titles } = await setup()
    for (const status of ["draft", "archived"]) await assign(classroom, await exercise(status, { status }))
    await assign(classroom, await exercise("Retiré"), { status: "archived" })
    await assign(classroom, await exerciseOf(await createEssential(course, { status: "draft" })))
    await assign(classroom, await exerciseOf(await createEssential(await createCourse({ level, status: "archived" }))))
    expect(await titles()).toEqual([])
  })

  test("la classe principale seulement", async () => {
    const { awa, exercise, titles } = await setup()
    const other = await createClassroom()
    await join(other.id, awa.id)
    await assign(other, await exercise("Autre classe"))
    expect(await titles()).toEqual([])
  })

  test("les progrès de l'élève : meilleur score, sessions terminées, médaille et session à reprendre", async () => {
    const { classroom, awa, exercise, home } = await setup()
    const [worked, untouched] = [await exercise("Travaillé"), await exercise("Intact")]
    for (const each of [worked, untouched]) await assign(classroom, each, { assigned_at: ago(0, 1) })
    await done(awa.id, worked.id, 40)
    const best = await done(awa.id, worked.id, 80)
    await session(awa.id, worked.id, { status: "abandoned" })
    const started = await session(awa.id, worked.id)
    await badge(best, "gold")
    await done((await student()).id, worked.id, 100)

    const rows = (await home()).assignedExercises
    expect(rows.map((row) => [row.title, row.bestScorePercent, row.completedCount, row.badgeLevel, row.startedSessionPublicId])).toEqual([
      ["Intact", null, 0, null, null],
      ["Travaillé", 80, 2, "gold", started.public_id],
    ])
  })

  test("assignés au même instant, à la même échéance : l'exercice de notion, puis celui de toute la leçon", async () => {
    const { classroom, course, assigned, titles } = await setup()
    await assign(classroom, await lessonWide(course, { title: "De la leçon", position: 1 }), { due_on: day(2), assigned_at: ago(0) })
    await assigned("De notion", { due_on: day(2), assigned_at: ago(0) })
    expect(await titles()).toEqual(["De notion", "De la leçon"])
  })

  test("un exercice de toute la leçon est à faire, et sa session dans l'activité récente", async () => {
    const { classroom, awa, course, titles, query } = await setup()
    const wide = await lessonWide(course, { title: "Bilan de la leçon" })
    await assign(classroom, wide)
    await done(awa.id, wide.id, 80)
    expect(await titles()).toEqual(["Bilan de la leçon"])
    expect((await query.recentSessions({ studentId: awa.id })).map(({ exerciseTitle }) => exerciseTitle)).toEqual(["Bilan de la leçon"])
  })
})

describe("l'activité récente", () => {
  test("les 10 dernières sessions touchées, terminées ou en cours, par dernière activité", async () => {
    const { awa, exercise, query } = await setup()
    const { id } = await exercise("Méiose")
    for (let index = 0; index < 11; index++) await done(awa.id, id, index * 5, { completed_at: ago(0, 20 - index) })
    const started_at = ago(0, 0.5)
    const current = await session(awa.id, id, { started_at, answered_count: 1 })
    await session(awa.id, id, { status: "abandoned" })
    await done((await student()).id, id, 100)

    const sessions = await query.recentSessions({ studentId: awa.id })
    expect(sessions.map(({ scorePercent }) => scorePercent)).toEqual([null, 50, 45, 40, 35, 30, 25, 20, 15, 10])
    expect(sessions[0]).toMatchObject({
      publicId: current.public_id,
      status: "started",
      answeredCount: 1,
      questionCount: 2,
      medal: null,
      lastAt: started_at,
    })
    expect(sessions[1]).toMatchObject({ status: "completed", answeredCount: 2, questionCount: 2 })
    expect(new Set(sessions.map((row) => `${row.exerciseTitle}/${row.materialName}/${row.materialSlug}`))).toEqual(
      new Set(["Méiose/SVT/svt"]),
    )
    expect(await query.recentSessions({ studentId: (await student()).id })).toEqual([])
  })

  test("une copie en cours d'un exercice ou d'une leçon retirés n'est plus proposée ; une copie terminée reste", async () => {
    const { awa, svt, level, exercise, query } = await setup()
    const [draft, archived] = [await exercise("Dépublié"), await exercise("Archivé")]
    const hidden = await createCourse({ material: svt, level })
    for (const each of [draft, archived, await lessonWide(hidden)]) await session(awa.id, each.id)
    const finished = await done(awa.id, draft.id, 60, { completed_at: ago(0, 1) })
    await update("exercises", draft.id, { status: "draft" })
    await update("exercises", archived.id, { archived_at: new Date() })
    await update("courses", hidden.id, { status: "draft" })
    expect((await query.recentSessions({ studentId: awa.id })).map(({ publicId }) => publicId)).toEqual([finished.public_id])
  })

  test("l'accueil ne la lit plus", async () => {
    const { awa, exercise, home } = await setup()
    await done(awa.id, (await exercise("Fait")).id, 80)
    const { result, statements } = await queriesOf(home)
    expect(result).not.toHaveProperty("recentSessions")
    expect(statements.filter((sql) => /COALESCE\([^)]*completed_at/i.test(sql))).toEqual([])
  })
})

describe("les fiches à revoir et les matières", () => {
  test("les lacunes à revoir de l'élève, avec leur fiche publiée", async () => {
    const { awa, course, essential, home } = await setup()
    await gap(awa.id, essential.id)
    await gap(awa.id, (await createEssential(course)).id, { status: "remediated" })
    await gap(awa.id, (await createEssential(course, { status: "archived" })).id)
    await gap((await student()).id, essential.id)
    expect((await home()).pendingGaps).toEqual([{ essentialName: "La méiose", essentialSlug: essential.slug, courseSlug: course.slug }])
  })

  test("les matières d'un cours publié du niveau, une fois chacune, dans l'ordre du programme puis par nom", async () => {
    const { level, svt, home } = await setup()
    const on = async (name: string, given: object = {}) => createCourse({ material: await createMaterial(name), level, ...given })
    await createCourse({ material: svt, level })
    for (const name of ["Anglais", "Allemand", "Mathématiques"]) await on(name)
    await on("Physique-Chimie", { status: "draft" })
    await on("Français", { level: await createLevel() })
    expect((await home()).subjects).toEqual([
      { slug: "mathematiques", name: "Mathématiques" },
      { slug: "svt", name: "SVT" },
      { slug: "allemand", name: "Allemand" },
      { slug: "anglais", name: "Anglais" },
    ])
  })

  test("le rang vient de materials.position ; à rang égal, par nom", async () => {
    const { level, svt, home } = await setup()
    await update("materials", svt.id, { position: 2 })
    for (const [name, position] of [
      ["Zoologie", 1],
      ["Mathématiques", 3],
      ["Botanique", 2],
    ] as const)
      await createCourse({ level, material: await createMaterial(name, { position }) })
    expect((await home()).subjects.map(({ slug }) => slug)).toEqual(["zoologie", "botanique", "svt", "mathematiques"])
  })

  test("aucune matière d'un cours réservé à une autre série", async () => {
    const { level, home } = await setup()
    await createCourse({ level, material: await createMaterial("Mathématiques"), series: await createSeries("D") })
    expect((await home()).subjects.map(({ slug }) => slug)).toEqual(["svt"])
  })
})

describe("la carte « prochaine étape »", () => {
  test("CA-D2 : deux exercices en retard et un à venir : le plus ancien en retard, et un autre en retard", async () => {
    const { assigned, step } = await setup()
    await assigned("Retard récent", { due_on: day(-1) })
    await assigned("Retard ancien", { due_on: day(-2), assigned_at: ago(5) })
    await assigned("Pour samedi", { due_on: day(3) })
    expect(await step()).toMatchObject({
      state: "late",
      exercise: { title: "Retard ancien" },
      otherLateCount: 1,
      doneCount: 0,
      totalCount: 3,
    })
  })

  test("CA-D3 : sans retard, l'échéance la plus proche, et la session à reprendre s'il y en a une", async () => {
    const { awa, assigned, step } = await setup()
    await assigned("Dans quatre jours", { due_on: day(4) })
    const near = await assigned("Demain", { due_on: day(1) })
    await assigned("Sans échéance")
    const first = await step()
    expect(first).toMatchObject({ state: "due", exercise: { title: "Demain" }, review: null, otherLateCount: 0 })
    expect(first.sessionPublicId).toBeNull()

    const copy = await session(awa.id, near.id)
    expect((await step()).sessionPublicId).toBe(copy.public_id)
  })

  test("CA-D3 : un exercice en retard déjà fait n'est ni en retard ni la prochaine étape", async () => {
    const { awa, assigned, step } = await setup()
    await done(awa.id, (await assigned("Fait en retard", { due_on: day(-1) })).id, 80)
    await assigned("À rendre", { due_on: day(2) })
    expect(await step()).toMatchObject({ state: "due", exercise: { title: "À rendre" }, doneCount: 1, totalCount: 2 })
  })

  test("l'enseignant qui a donné l'exercice le signe ; un enseignant anonymisé ne signe rien", async () => {
    const { assigned, step } = await setup()
    const teacher = await create("users", { role: "teacher", last_name: "Kouassi", gender: "male" })
    await assigned("Signé", { due_on: day(1), assigned_by_id: teacher.id })
    expect((await step()).assigner).toEqual({ gender: "male", lastName: "Kouassi" })
    await update("users", teacher.id, { anonymized_at: new Date() })
    expect((await step()).assigner).toBeNull()
  })

  test("CA-D4 : tout est fait et des fiches attendent : la plus ancienne à revoir, sa note et sa matière", async () => {
    const { awa, course, assigned, step, home } = await setup()
    await done(awa.id, (await assigned("Fait", { due_on: day(1) })).id, 100)
    const [recent, older] = [await createEssential(course, { name: "Récente" }), await createEssential(course, { name: "Ancienne" })]
    await gap(awa.id, recent.id, { created_at: ago(1) })
    await gap(awa.id, older.id, { created_at: ago(3) })

    expect(await step()).toMatchObject({
      state: "review",
      review: {
        essentialName: "Ancienne",
        essentialSlug: older.slug,
        courseSlug: course.slug,
        materialName: "SVT",
        materialSlug: "svt",
        scorePercent: 40,
      },
    })
    expect((await home()).pendingGaps.map(({ essentialName }) => essentialName)).toEqual(["Récente", "Ancienne"])
  })

  test("CA-D4 : la fiche à revoir d'un autre élève ne se montre jamais", async () => {
    const { classroom, awa, essential, assigned, step } = await setup()
    await done(awa.id, (await assigned("Fait", { due_on: day(1) })).id, 80)
    await gap((await student(classroom.id)).id, essential.id)
    expect(await step()).toMatchObject({ state: "all_done", review: null })
  })

  test("une fiche à revoir ne passe jamais avant le travail de l'enseignant", async () => {
    const { awa, essential, assigned, step } = await setup()
    await assigned("Pas fait", { due_on: day(1) })
    await gap(awa.id, essential.id)
    expect((await step()).state).toBe("due")
  })

  test("CA-D5 : tout l'assigné fait, rien à revoir : « all_done » et le compte", async () => {
    const { awa, assigned, step } = await setup()
    for (const title of ["Un", "Deux"]) await done(awa.id, (await assigned(title, { due_on: day(1) })).id, 80)
    expect(await step()).toMatchObject({ state: "all_done", doneCount: 2, totalCount: 2 })
  })

  test("CA-D6 : rien d'assigné : « unassigned » ; une assignation retirée n'en est pas une", async () => {
    const { assigned, step } = await setup()
    expect(await step()).toMatchObject({ state: "unassigned", exercise: null, totalCount: 0 })
    await assigned("Retiré", { due_on: day(1), status: "archived" })
    expect((await step()).state).toBe("unassigned")
  })

  test("J : deux exercices dus le même jour : celui déjà commencé d'abord, avec sa session", async () => {
    const { awa, assigned, step } = await setup()
    await assigned("Pas commencé", { due_on: day(2), assigned_at: ago(1) })
    const started = await assigned("Commencé", { due_on: day(2), assigned_at: ago(3) })
    const copy = await session(awa.id, started.id)
    const next = await step()
    expect([next.state, next.exercise?.title, next.sessionPublicId]).toEqual(["due", "Commencé", copy.public_id])
  })

  test("J : deux retards du même jour : le commencé d'abord ; un commencé dû plus tard ne passe pas devant", async () => {
    const { awa, assigned, step } = await setup()
    await assigned("Retard pas commencé", { due_on: day(-3), assigned_at: ago(5) })
    await session(awa.id, (await assigned("Retard commencé", { due_on: day(-3), assigned_at: ago(6) })).id)
    await session(awa.id, (await assigned("Retard moins ancien", { due_on: day(-1), assigned_at: ago(5) })).id)
    expect(await step()).toMatchObject({ state: "late", exercise: { title: "Retard commencé" }, otherLateCount: 2 })
  })

  test("J : rien d'assigné : l'exercice conseillé du niveau, sa matière, sa taille, rien de commencé", async () => {
    const { exercise, step } = await setup()
    const advised = await exercise("Conseillé", { questions: 4 })
    const next = await step()
    expect([next.state, next.exercise, next.sessionPublicId]).toEqual(["unassigned", null, null])
    expect(next.recommended).toEqual({
      publicId: advised.public_id,
      title: "Conseillé",
      materialName: "SVT",
      materialCategory: "science",
      materialSlug: "svt",
      exerciseType: "fixation",
      questionCount: 4,
      badgeLevel: null,
      bestScorePercent: null,
      completedCount: 0,
      startedSessionPublicId: null,
      dueOn: null,
      answeredCount: 0,
    })
  })

  test("J : l'exercice conseillé se reprend quand une copie est en cours : la carte dit à quelle question", async () => {
    const { awa, exercise, step } = await setup()
    const copy = await session(awa.id, (await exercise("Conseillé", { questions: 3 })).id, { answered_count: 1 })
    const next = await step()
    expect(next.recommended).toMatchObject({ startedSessionPublicId: copy.public_id, answeredCount: 1 })
    expect(next.sessionPublicId).toBe(copy.public_id)
  })

  test("J : tout l'assigné est fait : le conseillé est le suivant du niveau ; sans exercice restant, aucun", async () => {
    const { awa, assigned, exercise, step } = await setup()
    expect((await step()).recommended).toBeNull()
    await done(awa.id, (await assigned("Fait", { due_on: day(1) })).id, 80)
    expect(await step()).toMatchObject({ state: "all_done", recommended: null })
    const advised = await exercise("Pour continuer")
    expect(await step()).toMatchObject({ state: "all_done", doneCount: 1, totalCount: 1, recommended: { publicId: advised.public_id } })
  })

  test("J : aucun conseillé tant qu'un exercice assigné attend, ni quand une fiche est à revoir", async () => {
    const { awa, essential, assigned, exercise, step } = await setup()
    await assigned("À faire", { due_on: day(1) })
    await exercise("Conseillé")
    expect((await step()).recommended).toBeNull()
    await db().deleteFrom("classroom_assignments").execute()
    await gap(awa.id, essential.id)
    expect(await step()).toMatchObject({ state: "review", recommended: null })
  })

  describe("une lecture de la carte échoue", () => {
    class Failing extends StudentHomeQuery {
      readonly #error: Error
      constructor(error: Error) {
        super()
        this.#error = error
      }
      protected override oldestReview(): Promise<never> {
        return Promise.reject(this.#error)
      }
    }

    test("panne de la base : rapportée, carte « failed », le reste de l'accueil est lu", async () => {
      const { awa, assigned } = await setup()
      await done(awa.id, (await assigned("Fait", { due_on: day(1) })).id, 80)
      const subscriber = { report: vi.fn() }
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
      errorReporter.subscribe(subscriber)
      const error = new pg.DatabaseError("boom", 4, "error")
      const row = defined(await new Failing(error).call({ studentId: awa.id }))
      errorReporter.unsubscribe(subscriber)
      log.mockRestore()

      expect([row.nextStep.state, row.nextStep.exercise, row.nextStep.sessionPublicId]).toEqual(["failed", null, null])
      expect([row.classroomName, row.assignedExercises.length]).toEqual(["Tle D 1", 1])
      const context = { screen: "student_home", part: "next_step" }
      expect(subscriber.report.mock.calls).toEqual([[error, expect.objectContaining({ handled: true, context })]])
    })

    test("toute autre erreur remonte", async () => {
      const { awa } = await setup()
      await expect(new Failing(new TypeError("bogue")).call({ studentId: awa.id })).rejects.toThrow("bogue")
    })
  })
})

describe("l'activation et la série de la semaine", () => {
  test("« Ton premier exercice » dure jusqu'à un exercice réussi à 10/20", async () => {
    const { awa, exercise, home } = await setup()
    const { id } = await exercise("Premier")
    expect((await home()).activated).toBe(false)
    await done(awa.id, id, 40)
    expect((await home()).activated).toBe(false)
    await done(awa.id, id, 50)
    expect((await home()).activated).toBe(true)
  })

  test("la série : les jours de la semaine avec une copie terminée, le lundi compris, pas le dimanche d'avant", async () => {
    const { awa, exercise, home } = await setup()
    const { id } = await exercise("Série")
    for (const at of ["2026-12-06T23:59:00Z", "2026-12-07T00:00:00Z", "2026-12-07T18:00:00Z", "2026-12-09T08:00:00Z"])
      await done(awa.id, id, 80, { completed_at: new Date(at) })
    const { streak } = await home(awa, "2026-12-09")
    expect([streak.days, streak.isVisible]).toEqual([2, true])
  })

  test("ni une copie commencée, ni celle d'un autre élève ne comptent ; une semaine vide ne montre rien", async () => {
    const { classroom, awa, exercise, home } = await setup()
    const { id } = await exercise("Série")
    await session(awa.id, id)
    await done((await student(classroom.id)).id, id, 80)
    expect((await home()).streak.isVisible).toBe(false)
  })
})

describe("lastClassroom : la dernière classe principale", () => {
  const last = ({ id }: Id, now?: Date) => new StudentHomeQuery().lastClassroom({ studentId: id, ...(now ? { now } : {}) })
  const member = (classroom: Id, { id }: Id, given: object = {}) =>
    create("classroom_students", { classroom_id: classroom.id, student_id: id, primary: true, ...given })
  const remove = async (classroom: Id, { id }: Id, at: Date) => {
    const removed_by_id = (await create("users", { role: "teacher" })).id
    const memberships = db().updateTable("classroom_students").set({ left_at: at, removed_at: at, removed_by_id })
    await memberships.where("student_id", "=", id).where("classroom_id", "=", classroom.id).execute()
  }
  const schoolOf = async ({ school_id }: { school_id: number }) =>
    db()
      .selectFrom("schools")
      .leftJoin("drenas", "drenas.id", "schools.drena_id")
      .where("schools.id", "=", school_id)
      .select(["schools.public_id as schoolPublicId", "drenas.public_id as drenaPublicId"])
      .executeTakeFirstOrThrow()

  test("IL-17 : la DRENA et l'établissement de la classe archivée, sans retrait", async () => {
    const school = await create("schools", { drena_id: (await create("drenas")).id })
    const archived = await createClassroom({ school_id: school.id, status: "archived" })
    const found = await last(await student(archived.id))
    expect(found).toEqual({ ...(await schoolOf(archived)), recentRemovalAt: null })
    expect(found.drenaPublicId).not.toBeNull()
  })

  test("IL-14 : la classe dont l'élève a été retiré, et l'heure d'un retrait de moins de 7 jours", async () => {
    const { classroom, awa } = await setup()
    const removedAt = ago(2)
    await remove(classroom, awa, removedAt)
    expect(await last(awa)).toEqual({ ...(await schoolOf(classroom)), recentRemovalAt: removedAt })
    expect((await last(awa, ago(-5))).recentRemovalAt).toEqual(removedAt)
    expect((await last(awa, new Date(ago(-5).getTime() + 1000))).recentRemovalAt).toBeNull()
  })

  test("une classe non quittée (archivée) d'abord, puis la plus récemment quittée ; jamais une secondaire", async () => {
    const [earlier, later] = [await createClassroom(), await createClassroom()]
    const awa = await student()
    await member(earlier, awa, { joined_at: ago(730), left_at: ago(365) })
    await member(later, awa, { joined_at: ago(365) })
    await remove(later, awa, ago(1))
    await member(await createClassroom(), awa, { primary: false, joined_at: ago(0, 1) })
    expect(await last(awa)).toMatchObject({ schoolPublicId: (await schoolOf(later)).schoolPublicId })

    const archived = await createClassroom({ status: "archived" })
    await member(archived, awa, { joined_at: ago(0, 1) })
    expect(await last(awa)).toMatchObject({ schoolPublicId: (await schoolOf(archived)).schoolPublicId, recentRemovalAt: null })
  })

  test("un retrait suivi d'une autre classe n'est plus récent ; jamais de classe : rien", async () => {
    const { classroom, awa } = await setup()
    await remove(classroom, awa, ago(3))
    await member(await createClassroom({ status: "archived" }), awa, { joined_at: new Date(ago(2).getTime() + HOUR) })
    expect((await last(awa)).recentRemovalAt).toBeNull()
    expect(await last(await student())).toEqual({ drenaPublicId: null, schoolPublicId: null, recentRemovalAt: null })
  })
})
