import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import type { AnswerKeyExercise, AnswerKeyModel } from "#contracts/teams/answer-keys.ts"
import answerKeys from "#server/api/teams/answer-keys.routes.ts"
import { kindQuestion } from "../../../assessment/queries/support.ts"
import { createCourse, createEssential, createQuestion, exerciseOf, lessonWide, revisionFigure } from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { modelOf } from "./taxonomy-support.ts"

withDatabase()
testApp(answerKeys)

const pathOf = (slug: string) => `/api/teams/courses/${slug}/answer-key` as const
const keyOf = async (slug: string) => modelOf<AnswerKeyModel>(await signInAs("team"), pathOf(slug))

it(
  "réservé à l'équipe : les autres lisent « introuvable », comme une leçon inconnue",
  inRollback(async () => {
    const course = await createCourse({ status: "draft" })
    const only404 = { visitor: 401, student: 404, teacher: 404, school_admin: 404 }
    await expectRights(`GET ${pathOf(course.slug)}`, { ...only404, team: 200 })
    await expectRights(`GET ${pathOf("inconnue")}`, { ...only404, team: 404 })
  }),
)

it(
  "les notions puis la leçon entière, avec figure, bonnes réponses et corrections ; ni point ni identifiant en base",
  inRollback(async () => {
    const course = await createCourse({ name: "Racines carrées", status: "draft", figures: [revisionFigure] })
    const wide = await lessonWide(course, { title: "Problème 1", status: "draft", position: 1, questions: 0 })
    const notion = await createEssential(course, { name: "Simplifier", status: "draft" })
    const noted = await exerciseOf(notion, { title: "A", status: "draft", position: 5, figure_key: "triangle-thales", questions: 0 })
    await exerciseOf(notion, { title: "Archivé", status: "archived" })
    await createQuestion(noted, "single_choice", ["Un", "Deux"], { right: 1, content: "Combien ?", explanation: "Rédigée.", points: 4 })

    const { kind, params, controls, description } = revisionFigure
    expect(await keyOf(course.slug)).toEqual({
      courseSlug: course.slug,
      courseName: "Racines carrées",
      status: "draft",
      questionsCount: 1,
      exercises: [
        {
          publicId: noted.public_id,
          title: "A",
          essentialName: "Simplifier",
          statement: null,
          statementBlocks: [],
          figure: { kind, params, controls, description },
          questions: [
            {
              position: 1,
              content: "Combien ?",
              kind: "choice",
              unit: null,
              tolerance: null,
              explanation: "Rédigée.",
              hint: null,
              blanks: [
                [
                  { content: "Un", matchContent: null, correct: true },
                  { content: "Deux", matchContent: null, correct: false },
                ],
              ],
            },
          ],
        },
        expect.objectContaining({ publicId: wide.public_id, essentialName: null, figure: null, questions: [] }),
      ],
    })
  }),
)

it(
  "une question à plusieurs cases : un groupe par case, dans l'ordre ; la tolérance à la française",
  inRollback(async () => {
    const course = await createCourse({ status: "draft" })
    const exercise = await exerciseOf(await createEssential(course), { questions: 0 })
    const answers = [
      { content: "4,5", blank: 1 },
      { content: "3", blank: 0 },
      { content: "3,0", blank: 0 },
    ]
    await kindQuestion(exercise.id, "numeric", answers, { unit: "cm", hint: "Pense au coefficient.", numeric_tolerance: 0.5 })
    await kindQuestion(exercise.id, "numeric", ["7"], { numeric_tolerance: 0 })
    // Le rang de case ne compte pas pour les autres types.
    await kindQuestion(exercise.id, "ordering", [
      { content: "Un", blank: 0 },
      { content: "Deux", blank: 1 },
    ])

    const [{ questions } = { questions: [] } as Partial<AnswerKeyExercise>] = (await keyOf(course.slug)).exercises
    expect(questions?.map(({ blanks }) => blanks.map((group) => group.map(({ content }) => content)))).toEqual([
      [["3", "3,0"], ["4,5"]],
      [["7"]],
      [["Un", "Deux"]],
    ])
    expect(questions?.[0]).toMatchObject({ unit: "cm", hint: "Pense au coefficient.", tolerance: "0,5" })
    expect(questions?.[1]).toMatchObject({ hint: null, tolerance: null })
  }),
)

it(
  "une leçon sans exercice répond une liste vide",
  inRollback(async () => {
    expect(await keyOf((await createCourse({ status: "draft" })).slug)).toMatchObject({ questionsCount: 0, exercises: [] })
  }),
)
