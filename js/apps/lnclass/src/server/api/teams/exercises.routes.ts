import { createHmac } from "node:crypto"
import type { Exercise } from "@lnclass/domain/assessment/entities/exercise"
import { ArchiveExercise } from "@lnclass/domain/assessment/use-cases/archive-exercise"
import { CorrectExerciseText, type ExerciseText } from "@lnclass/domain/assessment/use-cases/correct-exercise-text"
import { PublishExercise } from "@lnclass/domain/assessment/use-cases/publish-exercise"
import type { Result } from "@lnclass/domain/shared/result"
import { z } from "zod"
import type { ExerciseTextModel, ExerciseTextRefusal } from "#contracts/teams/exercises.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { forbidden, notFound, sendErrors, sendResult } from "#server/http/responses.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { contentDependencies, reasonOf } from "./publish-cascade.ts"
import { done, refused } from "./taxonomy.ts"
import { textErrors } from "./text-errors.ts"

const PATH = "/api/teams/exercises/:public_id"

type Given = Readonly<Record<string, unknown>>
type Kind = "question" | "answer"

const dependencies = () => ({ exercises: new ExerciseRepository(), ...contentDependencies() })

/** Le nom d'une question ou d'une proposition dans le formulaire : son identifiant en base ne sort pas. */
const keyOf = (publicId: string, kind: Kind, id: number): string =>
  createHmac("sha256", secretDigestKey()).update(`exercise-text:${publicId}:${kind}:${id}`).digest("hex").slice(0, 16)

function textModel({ publicId, status, title, statement, hint, questions }: Exercise): ExerciseTextModel {
  return {
    publicId,
    status,
    title: title ?? "",
    statement: statement ?? "",
    hint: hint ?? "",
    questions: questions.map((question) => ({
      key: keyOf(publicId, "question", question.id),
      type: question.questionType,
      content: question.content ?? "",
      explanation: question.explanation ?? "",
      hint: question.hint ?? "",
      answers: question.answers.map(({ id, content, matchContent, correct, blank }) => ({
        key: keyOf(publicId, "answer", id),
        content,
        matchContent,
        correct: correct === true,
        blank,
      })),
    })),
  }
}

const isGiven = (value: unknown): value is Given => typeof value === "object" && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === "string" ? value : "")
/** Une entrée forgée (un texte à la place d'une question) est écartée : le use case refuse alors la structure (422). */
const entriesOf = (value: unknown): [string, Given][] =>
  isGiven(value) ? Object.entries(value).filter((entry): entry is [string, Given] => isGiven(entry[1])) : []

/**
 * La bonne réponse : « key » (une seule juste), « keys[case] » (une liste par case), ou « correct » par proposition.
 * Un nom inconnu prend l'identifiant 0, qu'aucune ligne ne porte : la structure est refusée.
 */
function textFrom(body: unknown, exercise: Exercise | null): ExerciseText {
  const ids = new Map<string, number>()
  for (const question of exercise?.questions ?? []) {
    ids.set(keyOf(exercise?.publicId ?? "", "question", question.id), question.id)
    for (const { id } of question.answers) ids.set(keyOf(exercise?.publicId ?? "", "answer", id), id)
  }
  const input = isGiven(body) ? body : {}
  const questions = entriesOf(input.questions).map(([key, question]) => {
    const right = [question.key, ...(isGiven(question.keys) ? Object.values(question.keys) : [])]
    return {
      id: ids.get(key) ?? 0,
      content: text(question.content),
      explanation: text(question.explanation),
      hint: text(question.hint),
      answers: entriesOf(question.answers).map(([answerKey, answer]) => ({
        id: ids.get(answerKey) ?? 0,
        content: text(answer.content),
        matchContent: typeof answer.match_content === "string" ? answer.match_content : null,
        correct: right.includes(answerKey) || answer.correct === "1",
      })),
    }
  })
  return { title: text(input.title), statement: text(input.statement), hint: text(input.hint), questions }
}

/** Refus : sa raison, et le numéro de la question qui attend son image. */
function transitioned(c: AppContext, result: Result<Exercise | null>): Response | Promise<Response> {
  if (!result.ok && result.code === "conflict") {
    const [number] = result.errors.number ?? []
    return refused(c, t(`teams.exercises.transition.refusals.${reasonOf(result.errors)}`, { number: String(number ?? "") }))
  }
  return sendResult(c, result, (exercise) =>
    exercise ? done(c, t(`teams.exercises.transition.${exercise.status}`, { title: exercise.title })) : notFound(c),
  )
}

export default (router: Router): void => {
  router.patch(`${PATH}/publish`, team(), async (c) =>
    transitioned(c, await new PublishExercise(dependencies()).call({ actor: c.var.actor, publicId: c.req.param("public_id") })),
  )

  router.patch(`${PATH}/archive`, team(), async (c) =>
    transitioned(c, await new ArchiveExercise(dependencies()).call({ actor: c.var.actor, publicId: c.req.param("public_id") })),
  )

  router.get(`${PATH}/texte`, team(), async (c) => {
    const { exercises, policy } = dependencies()
    // La règle répond avant toute lecture.
    if (!policy.call({ actor: c.var.actor }).ok) return forbidden(c)
    const exercise = await exercises.findByPublicId({ publicId: c.req.param("public_id") })
    return exercise === null ? notFound(c) : c.json<ExerciseTextModel>(textModel(exercise))
  })

  router.patch(`${PATH}/texte`, team(), async (c) => {
    const publicId = c.req.param("public_id")
    // Un corps forgé n'est pas une erreur de forme (400) : la structure est refusée, comme une question ajoutée.
    const body = await readJson(c, z.unknown())
    const needs = dependencies()
    const given = textFrom(body, await needs.exercises.findByPublicId({ publicId }))
    const result = await new CorrectExerciseText(needs).call({ actor: c.var.actor, publicId, text: given })
    if (!result.ok && result.code === "invalid") {
      const exercise = await needs.exercises.findByPublicId({ publicId })
      if (exercise === null) return notFound(c)
      const extra: ExerciseTextRefusal = { exercise: textModel(exercise) }
      return sendErrors(c, textErrors(result.errors, "teams.exercises.text_errors"), 422, extra)
    }
    return sendResult(c, result, (exercise) =>
      exercise ? done(c, t("teams.exercises.update_text.updated", { title: exercise.title })) : notFound(c),
    )
  })
}
