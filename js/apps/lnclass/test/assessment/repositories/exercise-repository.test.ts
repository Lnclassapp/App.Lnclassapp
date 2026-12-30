import { databaseTransaction, db, jsonb, transaction } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { Exercise } from "@lnclass/domain/assessment/entities/exercise"
import type { Question } from "@lnclass/domain/assessment/entities/question"
import { EssentialOutsideCourse, ImageUnavailable } from "@lnclass/domain/assessment/ports/exercise-repository-port"
import { ContentImage } from "@lnclass/domain/shared/content-image"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import {
  ExerciseRepository,
  type NewAnswer,
  type NewExercise,
  type NewQuestion,
} from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { count, exerciseWith, one, publishedEssential, questionImage, sessionRow } from "./support.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const repository = new ExerciseRepository()
const AT = new Date("2026-09-25T10:00:00Z")
const day = (days: number) => new Date(AT.getTime() + days * 86_400_000)

const answer = (content: string, correct: boolean, more: { matchContent?: string; blank?: number } = {}) =>
  ({ content, correct, ...more }) satisfies NewAnswer
const question = (content: string, more: Partial<NewQuestion> = {}): NewQuestion => ({
  content,
  explanation: "Parce que.",
  questionType: "true_false",
  answers: [answer("Vrai", true), answer("Faux", false)],
  ...more,
})

async function setup() {
  const essential = await publishedEssential()
  const exercise = (more: Partial<NewExercise> = {}): NewExercise => ({
    essentialId: essential.id,
    authorId: essential.author_id,
    title: "Quiz",
    exerciseType: "fixation",
    questions: [question("La mitose donne deux cellules.")],
    ...more,
  })
  return { essential, exercise, save: (more: Partial<NewExercise> = {}) => repository.create({ exercise: exercise(more) }) }
}
const found = async (id: number) => {
  const exercise = await repository.find({ id })
  if (!exercise) throw new Error("exercice perdu")
  return exercise
}

const devoir = [
  question("Calcule MN.", { explanation: "4 cm", questionType: "numeric", points: 2.5, unit: "cm", answers: [answer("4", true)] }),
  question("Explique.", { questionType: "written", points: 3.5, starter: "Car…", criteria: ["Je cite", "Je compare"], answers: [] }),
  question("Construis.", { questionType: "notebook", points: 1.5, answers: [] }),
  question("Choisis ___.", { questionType: "select", answers: [answer("A", true), answer("B", false)] }),
]
const [mesure] = devoir as [NewQuestion]

describe("créer et relire", () => {
  test(
    "crée un exercice brouillon en fin de leçon, avec ses questions et propositions ordonnées",
    inRollback(async () => {
      const { essential, save } = await setup()
      await exerciseWith({ essential_id: essential.id })

      const created = await save({ questions: [question("Q1"), question("Q2")] })

      expect(created).toBeInstanceOf(Exercise)
      expect([created.status, created.position, created.publicId.length]).toEqual(["draft", 2, 14])
      expect(created.questions.map((it) => [it.position, it.content])).toEqual([
        [1, "Q1"],
        [2, "Q2"],
      ])
      expect(created.questions[0]?.answers.map((it) => [it.position, it.content, it.correct])).toEqual([
        [1, "Vrai", true],
        [2, "Faux", false],
      ])
      expect(created.parentsPublished).toBe(true)
      expect(created.isPublishable).toBe(true)
    }),
  )

  test(
    "écrit et relit la marge d'un nombre et le côté droit des paires (ADR-0091)",
    inRollback(async () => {
      const { save } = await setup()
      const number = question("Combien ?", { questionType: "numeric", numericTolerance: 0.05, answers: [answer("3,5", true)] })
      const pairs = question("Relie.", {
        questionType: "matching",
        answers: ["a", "b", "c"].map((it) => answer(it, true, { matchContent: it.toUpperCase() })),
      })

      const { questions } = await save({ questions: [number, pairs] })

      expect(questions.map((it) => it.numericTolerance)).toEqual([0.05, null])
      expect(questions.map((it) => it.answers.map(({ matchContent }) => matchContent))).toEqual([[null], ["A", "B", "C"]])
    }),
  )

  test(
    "garde la position et le statut fournis",
    inRollback(async () => {
      const { save } = await setup()
      const created = await save({ position: 9, status: "published", questions: [question("Q", { position: 4 })] })

      expect([created.position, created.status, created.questions[0]?.position]).toEqual([9, "published", 4])
    }),
  )

  test(
    "relit un exercice par public_id ou par id avec la publication de ses parents, null sinon",
    inRollback(async () => {
      const essential = await publishedEssential({ status: "draft" })
      const record = await exerciseWith({ essential_id: essential.id })

      const byPublicId = await repository.findByPublicId({ publicId: record.public_id })
      expect(byPublicId?.parentsPublished).toBe(false)
      expect(byPublicId?.questions).toHaveLength(2)
      expect(await repository.find({ id: record.id })).toEqual(byPublicId)
      expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
      expect(await repository.find({ id: 0 })).toBeNull()
    }),
  )

  test(
    "un exercice de toute la leçon d'un cours en brouillon n'a pas ses parents publiés",
    inRollback(async () => {
      const lessonWide = async (status: string) => exerciseWith({ essential_id: null, course_id: (await create("courses", { status })).id })
      expect((await found((await lessonWide("draft")).id)).parentsPublished).toBe(false)
      expect((await found((await lessonWide("published")).id)).parentsPublished).toBe(true)
    }),
  )

  test(
    "relit l'indice et le sujet de devoir d'un exercice de sujet ; un exercice de notion n'a ni l'un ni l'autre (ADR-0121)",
    inRollback(async () => {
      const course_id = (await create("courses", { status: "published" })).id
      const subject = await create("subjects", { course_id })
      const record = await exerciseWith({ essential_id: null, course_id, subject_id: subject.id, hint: "Écris les côtés." })
      const plain = await found((await exerciseWith()).id)

      const exercise = await found(record.id)
      expect([exercise.hint, exercise.subjectId]).toEqual(["Écris les côtés.", subject.id])
      expect([plain.hint, plain.subjectId, plain.statementBlocks, plain.questions.map((it) => it.points)]).toEqual([
        null,
        null,
        null,
        [1, 1],
      ])
    }),
  )

  test(
    "écrit et relit à l'identique les points, l'unité, le début de phrase, la grille et le sujet en blocs (ADR-0115)",
    inRollback(async () => {
      const { save } = await setup()
      const statementBlocks = [{ type: "paragraph", text: "Sujet" }]
      const exercise = await found((await save({ questions: devoir, statementBlocks })).id)

      expect(exercise.statementBlocks).toEqual(statementBlocks)
      expect(exercise.questions.map((it) => [it.questionType, it.points, it.unit, it.starter, it.criteria, it.isAutoGraded])).toEqual([
        ["numeric", 2.5, "cm", null, [], true],
        ["written", 3.5, null, "Car…", ["Je cite", "Je compare"], false],
        ["notebook", 1.5, null, null, [], false],
        ["select", 1, null, null, [], true],
      ])
      expect(exercise.questions[3]?.answers.map((it) => [it.content, it.correct])).toEqual([
        ["A", true],
        ["B", false],
      ])
      expect(exercise.isPublishable).toBe(true)
    }),
  )

  test(
    "un début de phrase vide, un indice vide, des critères vides et un sujet en blocs vide sont écrits comme absents",
    inRollback(async () => {
      const { save } = await setup()
      const empty = question("Explique.", {
        questionType: "written",
        starter: "  ",
        hint: " \n",
        criteria: ["", " Je cite ", "  "],
        answers: [],
      })
      const created = await save({ questions: [empty], statementBlocks: [] })

      expect([created.questions[0]?.starter, created.questions[0]?.hint, created.questions[0]?.criteria]).toEqual([null, null, ["Je cite"]])
      expect((await one("questions", created.questions[0]?.id ?? 0)).starter).toBeNull()
      expect((await one("exercises", created.id)).statement_blocks).toBeNull()
    }),
  )

  test(
    "écrit et relit l'indice d'une question et la case de chaque réponse",
    inRollback(async () => {
      const { save } = await setup()
      const boxes = question("AN = ___  MN = ___", {
        questionType: "numeric",
        hint: " Pense au coefficient. ",
        answers: [answer("3", true, { blank: 0 }), answer("4", true, { blank: 1 })],
      })
      const [first, second] = (await save({ questions: [boxes, question("Sans indice.")] })).questions

      expect([first?.hint, first?.blanks, first?.answers.map((it) => it.blank)]).toEqual(["Pense au coefficient.", 2, [0, 1]])
      expect([second?.hint, second?.blanks]).toEqual([null, 1])
    }),
  )

  test.each([
    ["des points hors bornes", { ...mesure, points: 0.3 }, "23514"],
    ["une unité trop longue", { ...mesure, unit: "a".repeat(11) }, "22001"],
    ["une proposition sans verdict", { ...mesure, answers: [{ content: "4", correct: null }] }, "23502"],
  ])("la base refuse %s", (_, refused, code) =>
    inRollback(async () => {
      const { save } = await setup()
      await expect(save({ questions: [refused] })).rejects.toMatchObject({ code })
    })(),
  )
})

describe("leçon et notion", () => {
  test(
    "crée un exercice de notion rattaché à la leçon de sa notion, avec son sujet",
    inRollback(async () => {
      const { essential, save } = await setup()
      const created = await save({ statement: "Soit ABC un triangle." })

      expect([created.courseId, created.essentialId, created.statement, created.isLessonWide]).toEqual([
        essential.course_id,
        essential.id,
        "Soit ABC un triangle.",
        false,
      ])
    }),
  )

  test(
    "crée un exercice de toute la leçon sans notion, après les autres",
    inRollback(async () => {
      const { essential, save } = await setup()
      await exerciseWith({ essential_id: essential.id })
      const created = await save({ essentialId: null, courseId: essential.course_id, exerciseType: "evaluation" })

      expect([created.essentialId, created.isLessonWide, created.position, created.parentsPublished]).toEqual([null, true, 2, true])
    }),
  )

  test(
    "refuse une notion d'une autre leçon, sans rien écrire",
    inRollback(async () => {
      const { save } = await setup()
      const other = await create("courses")

      await expect(save({ courseId: other.id })).rejects.toBeInstanceOf(EssentialOutsideCourse)
      expect(await count("exercises")).toBe(0)
    }),
  )

  test(
    "forCourse liste les exercices de notion dans l'ordre des notions, puis ceux de toute la leçon",
    inRollback(async () => {
      const { essential } = await setup()
      const { course_id } = essential
      const second = await publishedEssential({ course_id })
      const lesson = await exerciseWith({ essential_id: null, course_id })
      const ofSecond = await exerciseWith({ essential_id: second.id })
      const ofFirst = await exerciseWith({ essential_id: essential.id })
      await exerciseWith()

      const listed = await repository.forCourse({ courseId: course_id })

      expect(listed.map((it) => it.publicId)).toEqual([ofFirst, ofSecond, lesson].map((it) => it.public_id))
      expect(listed.map((it) => [it.isLessonWide, it.questions.length])).toEqual([
        [false, 2],
        [false, 2],
        [true, 2],
      ])
      expect(await repository.forCourse({ courseId: 0 })).toEqual([])
    }),
  )

  test(
    "donne la prochaine position libre, partagée par toute la leçon",
    inRollback(async () => {
      const { essential } = await setup()
      const sibling = await publishedEssential({ course_id: essential.course_id })
      const empty = await publishedEssential()
      await exerciseWith({ essential_id: essential.id, position: 3 })

      expect(await repository.nextPositions({ essentialIds: [essential.id, sibling.id, empty.id] })).toEqual(
        new Map([
          [essential.id, 4],
          [sibling.id, 4],
          [empty.id, 1],
        ]),
      )
      expect(await repository.nextPositions({ essentialIds: [] })).toEqual(new Map())
      await expect(repository.nextPositions({ essentialIds: [0] })).rejects.toThrow("introuvable")
    }),
  )

  test(
    "donne les clés de doublon, pour les fiches demandées ou toutes",
    inRollback(async () => {
      const { essential } = await setup()
      await exerciseWith({ essential_id: essential.id, title: "Quiz  Génétique" })
      const other = await exerciseWith({ title: "Autre" })

      const [mine, theirs] = [`${essential.id}|quiz genetique`, `${other.essential_id}|autre`]
      expect(await repository.existingKeys({ essentialIds: [essential.id] })).toEqual(new Set([mine]))
      expect(await repository.existingKeys({ essentialIds: [] })).toEqual(new Set())
      expect(await repository.existingKeys()).toEqual(new Set([mine, theirs]))
    }),
  )
})

describe("draftPublicIds (« Tout publier », ADR-0035)", () => {
  test(
    "liste les brouillons des fiches publiées d'un cours, ou d'une fiche",
    inRollback(async () => {
      const course_id = (await create("courses", { status: "published" })).id
      const [first, second] = [await publishedEssential({ course_id }), await publishedEssential({ course_id })]
      const drafted = await publishedEssential({ course_id, status: "draft" })
      const draft = (essential_id: number, position: number, status = "draft") => exerciseWith({ essential_id, position, status }, 0)
      const b = await draft(first.id, 2)
      const a = await draft(first.id, 1)
      const c = await draft(second.id, 3)
      await draft(first.id, 4, "published")
      await draft(second.id, 5, "archived")
      await draft(drafted.id, 6)
      await draft((await publishedEssential()).id, 1)
      const ids = (...exercises: { public_id: string }[]) => exercises.map((it) => it.public_id)

      expect(await repository.draftPublicIds({ courseId: course_id })).toEqual(ids(a, b, c))
      expect(await repository.draftPublicIds({ essentialId: first.id })).toEqual(ids(a, b))
      expect(await repository.draftPublicIds({ essentialId: drafted.id })).toEqual([])
      expect(await repository.draftPublicIds({})).toEqual([])
    }),
  )

  test(
    "suit aussi les exercices de toute la leçon, après ceux des notions",
    inRollback(async () => {
      const { essential } = await setup()
      const { course_id } = essential
      const lesson = await exerciseWith({ essential_id: null, course_id, status: "draft" })
      const ofEssential = await exerciseWith({ essential_id: essential.id, status: "draft" })
      await exerciseWith({ essential_id: (await publishedEssential({ course_id, status: "draft" })).id, status: "draft" })

      expect(await repository.draftPublicIds({ courseId: course_id })).toEqual([ofEssential.public_id, lesson.public_id])
    }),
  )
})

describe("modifier", () => {
  test(
    "met à jour l'exercice seul, ou remplace aussi ses questions",
    inRollback(async () => {
      const { save } = await setup()
      const questions = [question("Nouvelle", { questionType: "single_choice", answers: [answer("A", false), answer("B", true)] })]
      const created = { ...(await save()), title: "  Quiz   révisé ", questions }

      const kept = await repository.update({ exercise: created, replaceQuestions: false })
      expect([kept.title, kept.questions.map((it) => it.content)]).toEqual(["Quiz révisé", ["La mitose donne deux cellules."]])

      const replaced = await repository.update({ exercise: created, replaceQuestions: true })
      expect(replaced.questions.map((it) => it.content)).toEqual(["Nouvelle"])
      expect([await count("questions", { exercise_id: created.id }), replaced.questions[0]?.answers.length]).toEqual([1, 2])
      expect(await db().selectFrom("answers").select("id").execute()).toHaveLength(2)
    }),
  )

  test(
    "remplacer les questions réécrit leurs points et ne touche pas au sujet en blocs",
    inRollback(async () => {
      const { save } = await setup()
      const statementBlocks = [{ type: "paragraph", text: "Sujet" }]
      const created = await save({ questions: devoir, statementBlocks })
      const edited = { ...created, questions: [{ ...mesure, points: 4 }], statementBlocks: null }

      const updated = await repository.update({ exercise: edited, replaceQuestions: true })
      expect(updated.questions.map((it) => it.points)).toEqual([4])
      expect(updated.statementBlocks).toEqual(statementBlocks)
    }),
  )

  test(
    "un exercice inchangé garde son updated_at ; un exercice inconnu lève",
    inRollback(async () => {
      const { save } = await setup()
      const created = await save()
      await db().updateTable("exercises").set({ updated_at: AT }).execute()

      await repository.update({ exercise: created, replaceQuestions: false })
      expect((await one("exercises", created.id)).updated_at).toEqual(AT)
      await expect(repository.update({ exercise: { ...created, id: 0 }, replaceQuestions: false })).rejects.toThrow("introuvable")
    }),
  )

  test(
    "publie en posant published_at une seule fois, archive en posant archived_at",
    inRollback(async () => {
      const { id } = await exerciseWith({ status: "draft", published_at: null })
      expect(await repository.transition({ id, to: "published", at: AT })).toBe(true)
      expect(await repository.transition({ id, to: "archived", at: day(1) })).toBe(true)
      expect(await one("exercises", id)).toMatchObject({ status: "archived", published_at: AT, archived_at: day(1) })
      await repository.transition({ id, to: "published", at: day(2) })

      expect(await one("exercises", id)).toMatchObject({ status: "published", published_at: AT, archived_at: null, updated_at: day(2) })
      await expect(repository.transition({ id, to: "draft" as "published", at: AT })).rejects.toThrow("transition impossible")
    }),
  )

  test(
    "sait si un exercice a des sessions",
    inRollback(async () => {
      const { id } = await exerciseWith()
      expect(await repository.hasSessions({ exerciseId: id })).toBe(false)
      await sessionRow({ student_id: (await create("users")).id, exercise_id: id })
      expect(await repository.hasSessions({ exerciseId: id })).toBe(true)
    }),
  )
})

describe("correctText (edition-lecon-equipe)", () => {
  test(
    "corrige les textes et la clé sur place ; une tentative passée garde son verdict, une nouvelle est jugée par la nouvelle clé",
    inRollback(async () => {
      const record = await exerciseWith({}, 1)
      const [row] = record.questions as [(typeof record.questions)[number]]
      const [oldKey, newKey] = row.answers.map(({ id }) => id) as [number, number]
      const session = await sessionRow({ student_id: (await create("users")).id, exercise_id: record.id, status: "completed" })
      const attempt = await create("question_attempts", {
        exercise_session_id: session.id,
        question_id: row.id,
        correct: true,
        selected_answer_ids: [oldKey],
      })
      const read = await found(record.id)
      const [current] = read.questions as [Question]
      const answers = current.answers.map((it) => it.with({ content: `${it.content} (corrigée)`, correct: it.id === newKey }))
      const exercise = new Exercise({
        ...read,
        title: "Titre corrigé",
        statement: "Sujet corrigé.",
        hint: "Indice.",
        questions: [current.with({ content: "Énoncé corrigé", explanation: "Corrigé.", answers })],
      })

      expect(await repository.lock({ id: record.id })).toBe(true)
      expect(await repository.correctText({ exercise })).toBe(true)

      const reread = await found(record.id)
      const [corrected] = reread.questions as [Question]
      expect([reread.title, reread.statement, reread.hint]).toEqual(["Titre corrigé", "Sujet corrigé.", "Indice."])
      expect([corrected.id, corrected.content, corrected.explanation]).toEqual([row.id, "Énoncé corrigé", "Corrigé."])
      expect(corrected.answerIds).toEqual(row.answers.map(({ id }) => id))
      expect(corrected.correctAnswerIds).toEqual([newKey])
      expect(corrected.answers[0]?.content).toBe("Proposition 1 (corrigée)")
      expect(await one("question_attempts", attempt.id)).toEqual(attempt)
      expect(await one("exercise_sessions", session.id)).toEqual(session)
      expect([corrected.isCorrect([oldKey]), corrected.isCorrect([newKey])]).toEqual([false, true])
    }),
  )

  test(
    "n'écrit jamais une question ni une proposition d'un autre exercice",
    inRollback(async () => {
      const [mine, other] = [await exerciseWith({}, 1), await exerciseWith({}, 1)]
      const [stranger] = (await found(other.id)).questions as [Question]
      const before = await found(other.id)
      const hacked = stranger.with({ content: "Piraté", answers: stranger.answers.map((it) => it.with({ content: "Piraté" })) })
      const exercise = new Exercise({ ...(await found(mine.id)), questions: [hacked] })

      await repository.correctText({ exercise })
      expect(await found(other.id)).toEqual(before)
    }),
  )
})

test("lock : une autre transaction attend la fin de la première avant de lire l'exercice ; un exercice inconnu lève", async () => {
  const { id } = await exerciseWith({ statement_blocks: jsonb([]) }, 0)
  const order: string[] = []
  let locked: () => void = () => {}
  const ready = new Promise<void>((resolve) => {
    locked = resolve
  })
  const first = transaction(async () => {
    await repository.lock({ id })
    locked()
    await new Promise((resolve) => setTimeout(resolve, 80))
    order.push("première")
  })
  await ready
  const second = transaction(async () => {
    await repository.lock({ id })
    order.push("seconde")
  })
  await Promise.all([first, second])

  expect(order).toEqual(["première", "seconde"])
  await expect(repository.lock({ id: 0 })).rejects.toThrow()
})

// ADR-0105 : une question cite son image par public_id ; l'enregistrement la rattache (si elle n'est à personne), écrit son texte
// de remplacement, et supprime l'image remplacée ou retirée.
describe("images des questions", () => {
  const illustrated = (content: string, publicId: string | null, alt: string | null = null, imageDescription: string | null = null) =>
    question(content, { imageDescription, image: publicId === null ? null : new ContentImage({ publicId, alt }) })

  test(
    "crée un exercice dont une question porte son image et sa description, relues",
    inRollback(async () => {
      const { save } = await setup()
      const image = await questionImage({}, "photo.png")

      const created = await save({
        questions: [illustrated("Q1", image.public_id, "Une pile", "Un circuit"), illustrated("Q2", null, null, "Une lampe")],
      })

      expect(created.questions.map((it) => [it.image?.publicId, it.image?.alt, it.image?.contentType, it.imageDescription])).toEqual([
        [image.public_id, "Une pile", "image/png", "Un circuit"],
        [undefined, undefined, undefined, "Une lampe"],
      ])
      expect((await one("question_images", image.id)).question_id).toBe(created.questions[0]?.id)
    }),
  )

  test(
    "remplacer les questions garde l'image citée, supprime la remplacée et le journalise",
    inRollback(async () => {
      const { exercise, save } = await setup()
      const [kept, replaced, fresh] = [await questionImage(), await questionImage(), await questionImage()]
      const { id } = await save({ questions: [illustrated("Q1", kept.public_id, "a"), illustrated("Q2", replaced.public_id, "b")] })
      const questions = [illustrated("Q1", kept.public_id, "a2"), illustrated("Q2", fresh.public_id, "c")]
      const lines: string[] = []
      captureLogs((line) => lines.push(line))

      const updated = await repository.update({ exercise: { ...exercise({ questions }), id }, replaceQuestions: true })
      captureLogs(null)

      expect(updated.questions.map(({ image }) => [image?.publicId, image?.alt])).toEqual([
        [kept.public_id, "a2"],
        [fresh.public_id, "c"],
      ])
      expect(await count("question_images", { id: replaced.id })).toBe(0)
      expect(lines.join()).toContain(replaced.public_id)
      expect(lines.join()).not.toContain(kept.public_id)
    }),
  )

  test(
    "une image d'un autre exercice, citée deux fois ou inconnue refuse l'écriture au lieu d'être perdue",
    inRollback(async () => {
      const { save } = await setup()
      const [owned] = (await exerciseWith({}, 1)).questions
      const foreign = await questionImage({ question_id: owned?.id ?? 0 })
      const twice = await questionImage()
      const exercises = await count("exercises")

      for (const questions of [
        [illustrated("Q1", foreign.public_id, "a")],
        [illustrated("Q1", twice.public_id, "a"), illustrated("Q2", twice.public_id, "b")],
        [illustrated("Q1", "inconnue", "a")],
      ])
        await expect(databaseTransaction.attempt(() => save({ questions }))).rejects.toThrow(ImageUnavailable)

      expect((await one("question_images", foreign.id)).question_id).toBe(owned?.id)
      expect((await one("question_images", twice.id)).question_id).toBeNull()
      expect(await count("exercises")).toBe(exercises)
    }),
  )

  test(
    "une question réécrite sans description d'image n'en garde aucune",
    inRollback(async () => {
      const { exercise, save } = await setup()
      const { id } = await save({ questions: [illustrated("Q1", null, null, "Un circuit")] })

      const updated = await repository.update({
        exercise: { ...exercise({ questions: [illustrated("Q1", null)] }), id },
        replaceQuestions: true,
      })

      expect(updated.questions.map((it) => it.imageDescription)).toEqual([null])
    }),
  )

  test(
    "retirer toutes les questions supprime leurs images sans heurter la clé étrangère",
    inRollback(async () => {
      const { exercise, save } = await setup()
      const image = await questionImage()
      const { id } = await save({ questions: [illustrated("Q1", image.public_id, "a")] })

      await repository.update({ exercise: { ...exercise({ questions: [question("Q")] }), id }, replaceQuestions: true })

      expect(await count("question_images", { id: image.id })).toBe(0)
    }),
  )
})
