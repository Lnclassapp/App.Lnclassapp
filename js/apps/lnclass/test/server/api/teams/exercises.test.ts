import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, expect, it, vi } from "vitest"
import type { ExerciseTextModel, QuestionTextModel } from "#contracts/teams/exercises.ts"
import exercises from "#server/api/teams/exercises.routes.ts"
import { attempt, badge, done, kindQuestion, pairs } from "../../../assessment/queries/support.ts"
import { createCourse, createEssential, createStudent, defined, exerciseOf } from "../../../catalog/queries/support.ts"
import { countOf, questionsOf, row } from "../../../catalog/repositories/support.ts"
import { expectRights, type SignedInClient, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { audits, modelOf, refusedWith, said, teamOnly } from "./taxonomy-support.ts"

withDatabase()
testApp(exercises)
afterEach(() => void vi.restoreAllMocks())

const PATH = "/api/teams/exercises"
const CHANGED = "L'exercice a changé depuis l'ouverture de cette fenêtre. Fermez-la et rouvrez-la."
type Given = NonNullable<Parameters<typeof exerciseOf>[1]>
const newExercise = async (given: Given = {}) => exerciseOf(await createEssential(await createCourse()), { title: "Méiose", ...given })
const textOf = (team: SignedInClient, publicId: string) => modelOf<ExerciseTextModel>(team, `${PATH}/${publicId}/texte`)
const answersOf = (questionId: number) =>
  db().selectFrom("answers").selectAll().where("question_id", "=", questionId).orderBy("position").execute()
const rightOf = async (questionId: number) => (await answersOf(questionId)).filter(({ correct }) => correct).map(({ position }) => position)

/** Ce qu'envoie la fenêtre, d'après ce qu'elle a reçu. */
const sent = ({ title, statement, hint, questions }: ExerciseTextModel, given: Record<string, unknown> = {}) => ({
  title,
  statement,
  hint,
  questions: Object.fromEntries(questions.map((question) => [question.key, fields(question)])),
  ...given,
})
const fields = ({ content, explanation, hint, answers }: QuestionTextModel) => ({
  content,
  explanation,
  hint,
  answers: Object.fromEntries(
    answers.map(({ key, content: text, matchContent }) => [
      key,
      { content: text, ...(matchContent !== null && { match_content: matchContent }) },
    ]),
  ),
})

it(
  "réservé à l'équipe ; rien n'est écrit pour les autres",
  inRollback(async () => {
    const { id, public_id } = await newExercise({ status: "draft" })
    await expectRights(`PATCH ${PATH}/${public_id}/publish`, teamOnly(200))
    await expectRights(`PATCH ${PATH}/${public_id}/archive`, teamOnly(422))
    await expectRights(`GET ${PATH}/${public_id}/texte`, teamOnly(200))
    await expectRights(`PATCH ${PATH}/${public_id}/texte`, teamOnly(422), { body: { title: "Forgé" } })
    expect(await row("exercises", id)).toMatchObject({ title: "Méiose", status: "draft" })
  }),
)

it(
  "ni création, ni modification de structure, ni suppression ; un exercice inconnu est introuvable",
  inRollback(async () => {
    const { public_id } = await newExercise()
    const team = await signInAs("team")
    const replies = [
      await team.get("/api/teams/essentials/x/exercises/new"),
      await team.post("/api/teams/essentials/x/exercises", {}),
      await team.get(`${PATH}/${public_id}/edit`),
      await team.patch(`${PATH}/${public_id}`, {}),
      await team.delete(`${PATH}/${public_id}`),
      await team.patch(`${PATH}/inconnu/publish`),
      await team.patch(`${PATH}/inconnu/archive`),
      await team.get(`${PATH}/inconnu/texte`),
      await team.patch(`${PATH}/inconnu/texte`, {}),
    ]
    expect(replies.map(({ status }) => status)).toEqual(Array(9).fill(404))
  }),
)

it(
  "publier un brouillon, avec sa trace au journal",
  inRollback(async () => {
    const { id, public_id } = await newExercise({ status: "draft" })
    const team = await signInAs("team")
    expect(await team.patch(`${PATH}/${public_id}/publish`)).toMatchObject(said("Exercice « Méiose » publié."))
    expect(await row("exercises", id)).toMatchObject({ status: "published", published_at: expect.any(Date) })
    expect(await audits()).toMatchObject([
      { action: "content.published", actor_id: team.user.id, subject_type: "Exercise", subject_id: id },
    ])
  }),
)

it(
  "refus de publier dits avec leur raison : sans question, notion en brouillon, image qui manque à la question 2",
  inRollback(async () => {
    const empty = await newExercise({ status: "draft", questions: 0 })
    const orphan = await exerciseOf(await createEssential(await createCourse(), { status: "draft" }), { status: "draft" })
    const imageless = await newExercise({ status: "draft", questions: 2 })
    const [, second] = await questionsOf(imageless)
    await db().updateTable("questions").set({ image_description: "Un circuit" }).where("id", "=", defined(second).id).execute()
    const team = await signInAs("team")
    const publish = ({ public_id }: { public_id: string }) => team.patch(`${PATH}/${public_id}/publish`)

    expect(await publish(empty)).toMatchObject(refusedWith("Ajoutez au moins une question bien construite avant de publier l'exercice."))
    expect(await publish(orphan)).toMatchObject(refusedWith("Publiez d'abord la fiche de révision et sa fiche de cours."))
    expect(await publish(imageless)).toMatchObject(refusedWith("La question 2 attend son image."))
    for (const { id } of [empty, orphan, imageless]) expect((await row("exercises", id)).status).toBe("draft")
  }),
)

it(
  "archiver garde les séances, leurs réponses et les médailles ; un second envoi est refusé",
  inRollback(async () => {
    const exercise = await newExercise()
    for (let index = 0; index < 3; index++) {
      const session = await done((await createStudent()).id, exercise.id, 80)
      await attempt(session)
      if (index < 2) await badge(session, "gold")
    }
    const kept = () => countOf("exercises", "questions", "answers", "exercise_sessions", "question_attempts", "exercise_badges")
    const before = await kept()
    const team = await signInAs("team")
    expect(await team.patch(`${PATH}/${exercise.public_id}/archive`)).toMatchObject(said("Exercice « Méiose » archivé."))
    expect((await row("exercises", exercise.id)).status).toBe("archived")
    expect(await kept()).toEqual(before)
    expect(before.slice(0, 4)).toEqual([1, 2, 8, 3])
    expect(await audits()).toMatchObject([{ action: "content.archived", subject_id: exercise.id }])
    expect(await team.patch(`${PATH}/${exercise.public_id}/archive`)).toMatchObject(
      refusedWith("Cet exercice est déjà dans cet état ou ne peut pas prendre ce statut. Rechargez la page pour voir son statut actuel."),
    )
  }),
)

it(
  "le texte d'un exercice publié, la bonne réponse marquée ; aucun identifiant en base",
  inRollback(async () => {
    const exercise = await newExercise({ questions: 1, statement: "Sujet." })
    const [question] = await questionsOf(exercise)
    const model = await textOf(await signInAs("team"), exercise.public_id)
    expect(model).toMatchObject({ publicId: exercise.public_id, status: "published", title: "Méiose", statement: "Sujet.", hint: "" })
    expect(model.questions).toMatchObject([
      {
        key: expect.stringMatching(/^[0-9a-f]{16}$/),
        type: "single_choice",
        answers: [{ correct: true, matchContent: null, blank: 0 }, { correct: false }, { correct: false }, { correct: false }],
      },
    ])
    const keys = model.questions.flatMap(({ key, answers }) => [key, ...answers.map((answer) => answer.key)])
    expect(new Set(keys).size).toBe(5)
    expect(JSON.stringify(model)).not.toMatch(new RegExp(`"id"|:${defined(question).id}\\b`))
  }),
)

it(
  "après une réponse d'élève, le texte et la bonne réponse changent ; la réponse passée garde son résultat",
  inRollback(async () => {
    const exercise = await newExercise({ questions: 1, statement: "Sujet." })
    const question = defined((await questionsOf(exercise))[0])
    const past = await attempt(await done((await createStudent()).id, exercise.id, 100), { questionId: question.id, correct: true })
    const team = await signInAs("team")
    const model = await textOf(team, exercise.public_id)
    const asked = defined(model.questions[0])
    const questions = { [asked.key]: { ...fields(asked), content: "Énoncé corrigé", key: defined(asked.answers[1]).key } }
    expect(await team.patch(`${PATH}/${exercise.public_id}/texte`, sent(model, { title: "Titre corrigé", questions }))).toMatchObject(
      said("Texte de l'exercice « Titre corrigé » enregistré."),
    )
    expect((await row("exercises", exercise.id)).title).toBe("Titre corrigé")
    expect((await questionsOf(exercise))[0]?.content).toBe("Énoncé corrigé")
    expect(await rightOf(question.id)).toEqual([2])
    const kept = await db().selectFrom("question_attempts").select("correct").where("id", "=", past.id).executeTakeFirstOrThrow()
    expect(kept.correct).toBe(true)
  }),
)

it(
  "un titre vide, un sujet retiré, des propositions vides : 422 avec le texte de chaque faute et l'exercice relu",
  inRollback(async () => {
    const exercise = await newExercise({ questions: 1, statement: "Sujet." })
    const team = await signInAs("team")
    const model = await textOf(team, exercise.public_id)
    const asked = defined(model.questions[0])
    const answers = Object.fromEntries(asked.answers.map(({ key }) => [key, { content: " " }]))
    const questions = { [asked.key]: { ...fields(asked), answers, key: defined(asked.answers[0]).key } }
    const reply = await team.patch(`${PATH}/${exercise.public_id}/texte`, sent(model, { title: " ", statement: "", questions }))
    expect(reply.status).toBe(422)
    expect(reply.json).toEqual({
      errors: {
        title: ["Ce champ est obligatoire."],
        statement: ["Ce champ est obligatoire."],
        "questions.1": ["Chaque proposition doit avoir un texte."],
      },
      exercise: model,
    })
    expect(await row("exercises", exercise.id)).toMatchObject({ title: "Méiose", statement: "Sujet." })
    expect(await audits()).toEqual([])
  }),
)

it(
  "un envoi forgé change la structure : 422, jamais une panne, rien n'est écrit",
  inRollback(async () => {
    const exercise = await newExercise({ questions: 1 })
    const [question] = await questionsOf(exercise)
    const team = await signInAs("team")
    const model = await textOf(team, exercise.public_id)
    const asked = defined(model.questions[0])
    const forged = [
      { title: "Forgé", questions: { [asked.key]: "x" } },
      { title: "Forgé", questions: "x" },
      sent(model, { title: "Forgé", questions: { [String(defined(question).id)]: fields(asked) } }),
      sent(model, { title: "Forgé", questions: { [asked.key]: { ...fields(asked), answers: {} } } }),
      "x",
    ]
    for (const body of forged) {
      const reply = await team.patch<{ errors: unknown }>(`${PATH}/${exercise.public_id}/texte`, JSON.stringify(body))
      expect(reply.status).toBe(422)
      expect(reply.json.errors).toEqual({ base: [CHANGED] })
    }
    expect((await row("exercises", exercise.id)).title).toBe("Méiose")
  }),
)

it(
  "les trois façons de dire la bonne réponse : une par case, plusieurs cochées ; une entrée forgée ne compte pas",
  inRollback(async () => {
    const exercise = await newExercise({ questions: 1 })
    const single = defined((await questionsOf(exercise))[0])
    const several = await kindQuestion(exercise.id, "multiple_correct_2", [
      { content: "A" },
      { content: "B" },
      { content: "C", correct: false },
    ])
    const team = await signInAs("team")
    const model = await textOf(team, exercise.public_id)
    const [one, many] = [defined(model.questions[0]), defined(model.questions[1])]
    const [a, b, c] = many.answers.map(({ key }) => key)
    const questions = {
      [one.key]: { ...fields(one), keys: { 0: defined(one.answers[2]).key, 1: { forgé: "x" } } },
      [many.key]: {
        ...fields(many),
        answers: {
          [defined(a)]: { content: "A", correct: "0" },
          [defined(b)]: { content: "B", correct: "1" },
          [defined(c)]: { content: "C", correct: "1" },
        },
      },
    }
    expect((await team.patch(`${PATH}/${exercise.public_id}/texte`, sent(model, { questions }))).status).toBe(200)
    expect([await rightOf(single.id), await rightOf(several.id)]).toEqual([[3], [2, 3]])
  }),
)

it(
  "relier : la colonne de droite se corrige avec sa paire",
  inRollback(async () => {
    const exercise = await newExercise({ questions: 0 })
    const { id } = await kindQuestion(exercise.id, "matching", pairs(["Paris", "France"], ["Rome", "Italie"], ["Madrid", "Espagne"]))
    const team = await signInAs("team")
    const model = await textOf(team, exercise.public_id)
    const asked = defined(model.questions[0])
    expect(asked.answers.map(({ matchContent }) => matchContent)).toEqual(["France", "Italie", "Espagne"])
    const given = fields(asked)
    given.answers[defined(asked.answers[0]).key] = { content: "Paris", match_content: "République française" }
    expect((await team.patch(`${PATH}/${exercise.public_id}/texte`, sent(model, { questions: { [asked.key]: given } }))).status).toBe(200)
    expect((await answersOf(id)).map(({ match_content }) => match_content)).toEqual(["République française", "Italie", "Espagne"])
  }),
)

it(
  "la règle répond avant toute lecture : refusée, le texte ne sort pas",
  inRollback(async () => {
    const { public_id } = await newExercise()
    const team = await signInAs("team")
    vi.spyOn(ManageContentPolicy.prototype, "call").mockReturnValue(failure("forbidden"))
    const reply = await team.get(`${PATH}/${public_id}/texte`)
    expect(reply.status).toBe(403)
    expect(reply.text).not.toContain("Méiose")
  }),
)
