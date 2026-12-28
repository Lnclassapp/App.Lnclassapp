import type { Actor } from "../../identity/entities/actor.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import { Exercise } from "../entities/exercise.ts"
import type { Question } from "../entities/question.ts"
import { Choice } from "../entities/question-kinds/choice.ts"
import { Select } from "../entities/question-kinds/select.ts"
import { isBlank, lengthOf, strip } from "../entities/text.ts"
import { errorCodes } from "./error-codes.ts"
import type { ExerciseWriteDependencies } from "./exercise-status-change.ts"

/** Le texte saisi. Les identifiants désignent les questions et propositions existantes, toutes et rien qu'elles. */
export type ExerciseText = {
  readonly title: string | null
  readonly statement: string | null
  readonly hint: string | null
  readonly questions: readonly QuestionText[]
}
export type QuestionText = {
  readonly id: number
  readonly content: string | null
  readonly explanation: string | null
  readonly hint: string | null
  readonly answers: readonly AnswerText[]
}
export type AnswerText = {
  readonly id: number
  readonly content: string | null
  readonly matchContent: string | null
  readonly correct: boolean
}

/** Types dont la bonne réponse se choisit parmi les propositions ; ailleurs, la proposition est la réponse (correct reste). */
const KEYED_KINDS: readonly unknown[] = [Choice, Select]

export class CorrectExerciseText {
  static readonly TEXT_MAX = 2_000
  static readonly HINT_MAX = 500
  static readonly ANSWER_MAX = 500

  readonly #deps: ExerciseWriteDependencies

  constructor(deps: ExerciseWriteDependencies) {
    this.#deps = deps
  }

  /**
   * Les tentatives passées gardent leur résultat : rien n'est recalculé ; la nouvelle bonne réponse vaut pour les tentatives
   * suivantes (décision du porteur, 2026-11-14).
   * → l'exercice relu | forbidden | not_found
   *   | invalid (base : ["structure_changed"] ; title, statement, hint : codes ; « questions.<n> » : codes de la question n)
   */
  async call(input: { actor: Actor | null; publicId: string; text: ExerciseText }): Promise<Result<Exercise | null>> {
    const { actor, publicId, text } = input
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    if (!actor) return failure("forbidden")

    const current = await this.#deps.exercises.findByPublicId({ publicId })
    if (!current) return failure("not_found")

    return this.#deps.transaction.call(() => this.#correct(actor, current, text))
  }

  /** Verrou puis relecture : la structure comparée est celle qui sera écrite (menace.md, n° 15). */
  async #correct(actor: Actor, { id, publicId }: Exercise, text: ExerciseText): Promise<Result<Exercise | null>> {
    const { exercises, auditLog, clock } = this.#deps
    await exercises.lock({ id })
    const exercise = await exercises.findByPublicId({ publicId })
    if (!exercise) return failure("not_found")
    if (!hasSameStructure(exercise, text)) return failure("invalid", { base: ["structure_changed"] })

    const corrected = correctedExercise(exercise, text)
    const errors = { ...exerciseErrors(exercise, corrected), ...questionErrors(exercise, corrected) }
    if (Object.keys(errors).length > 0) return failure("invalid", errors)

    const at = clock.now()
    await exercises.correctText({ exercise: corrected })
    await auditLog.record({
      action: "content.corrected",
      actorId: actor.userId,
      at,
      subjectType: "Exercise",
      subjectId: id,
      metadata: { public_id: publicId, answer_key_changed: keyChanges(exercise, corrected) },
    })
    return success(await exercises.findByPublicId({ publicId }))
  }
}

/** Les mêmes identifiants, répétitions comprises, dans n'importe quel ordre. */
function sameIds(left: readonly number[], right: readonly number[]): boolean {
  const sorted = right.toSorted((a, b) => a - b)
  return left.length === right.length && left.toSorted((a, b) => a - b).every((id, index) => id === sorted[index])
}

const ids = (list: readonly { readonly id: number }[]): number[] => list.map(({ id }) => id)

const hasSameStructure = (exercise: Exercise, { questions }: ExerciseText): boolean =>
  sameIds(ids(questions), ids(exercise.questions)) &&
  exercise.questions.every((question) => sameIds(ids(questions.find(({ id }) => id === question.id)?.answers ?? []), question.answerIds))

const find = <T extends { readonly id: number }>(list: readonly T[], id: number): T => {
  const found = list.find((item) => item.id === id)
  if (!found) throw new Error(`identifiant absent de la saisie : ${id}`)
  return found
}

function correctedExercise(exercise: Exercise, { title, statement, hint, questions }: ExerciseText): Exercise {
  const corrected = exercise.questions.map((question) => correctedQuestion(question, find(questions, question.id)))
  return new Exercise({ ...exercise, title, statement, hint, questions: corrected })
}

const stripped = (text: string | null): string => strip(text ?? "")
/** strip.presence de Rails. */
const presence = (text: string | null): string | null => {
  const value = stripped(text)
  return isBlank(value) ? null : value
}

function correctedQuestion(question: Question, given: QuestionText): Question {
  const keyed = KEYED_KINDS.includes(question.kind)
  return question.with({
    content: stripped(given.content),
    explanation: presence(given.explanation),
    hint: presence(given.hint),
    answers: question.answers.map((answer) => {
      const input = find(given.answers, answer.id)
      return answer.with({
        content: stripped(input.content),
        matchContent: answer.matchContent === null ? null : presence(input.matchContent),
        correct: keyed ? input.correct : answer.correct,
      })
    }),
  })
}

/** Le sujet est obligatoire s'il l'était (ADR-0113 §4.4) ; les bornes sont celles de l'entité. */
function exerciseErrors(exercise: Exercise, corrected: Exercise): Record<string, readonly string[]> {
  const found = corrected.isValid ? {} : errorCodes(corrected.errors)
  const errors: Record<string, readonly string[]> = {}
  for (const field of ["title", "statement", "hint"]) {
    const codes = found[field]
    if (codes) errors[field] = codes
  }
  if (!isBlank(exercise.statement) && corrected.statement === null) errors.statement = ["blank"]
  return errors
}

/**
 * Par question, numérotée à partir de 1 : textes vides ou trop longs, puis les règles de son type (ADR-0039, ADR-0115). Une règle
 * que la question cassait déjà à l'import ne bloque pas une coquille, sauf si la bonne réponse ou un texte relié change.
 */
function questionErrors(exercise: Exercise, corrected: Exercise): Record<string, readonly string[]> {
  const errors: Record<string, readonly string[]> = {}
  corrected.questions.forEach((question, index) => {
    const before = find(exercise.questions, question.id)
    let codes = textErrors(question)
    if (codes.length === 0) {
      const known = isKeyOrMatchChanged(before, question) ? [] : before.structureErrors
      codes = question.structureErrors.filter((code) => !known.includes(code))
    }
    if (codes.length > 0) errors[`questions.${index + 1}`] = [...new Set(codes)]
  })
  return errors
}

function textErrors({ content, explanation, hint, answers }: Question): string[] {
  const { TEXT_MAX, HINT_MAX, ANSWER_MAX } = CorrectExerciseText
  const isLonger = (text: string | null, max: number): boolean => lengthOf(text ?? "") > max
  const codes: string[] = []
  if (content === "") codes.push("content_blank")
  if (isLonger(content, TEXT_MAX) || isLonger(explanation, TEXT_MAX) || isLonger(hint, HINT_MAX)) codes.push("too_long")
  if (answers.some((answer) => answer.content === "")) codes.push("answer_blank")
  if (answers.some((answer) => isLonger(answer.content, ANSWER_MAX) || isLonger(answer.matchContent, ANSWER_MAX))) codes.push("too_long")
  return codes
}

const isKeyChanged = (before: Question, after: Question): boolean => !sameIds(before.correctAnswerIds, after.correctAnswerIds)

const isKeyOrMatchChanged = (before: Question, after: Question): boolean =>
  isKeyChanged(before, after) ||
  before.answers.some((answer, index) => answer.matchContent !== (after.answers[index]?.matchContent ?? null))

/** Les questions dont la bonne réponse a changé, pour le journal. */
const keyChanges = (exercise: Exercise, corrected: Exercise): number[] =>
  ids(exercise.questions.filter((question) => isKeyChanged(question, find(corrected.questions, question.id))))
