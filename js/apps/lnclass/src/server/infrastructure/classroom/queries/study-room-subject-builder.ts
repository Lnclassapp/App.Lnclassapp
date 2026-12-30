import { type AnswersTable, db, type ExercisesTable, type QuestionsTable, type StudyRoomSessionsTable } from "@lnclass/db"
import { Blanks } from "@lnclass/domain/assessment/entities/question-kinds/blanks"
import { RubyRandom } from "@lnclass/domain/assessment/entities/ruby-random"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { Selectable } from "kysely"
import { t } from "#i18n/server.ts"
import { anyId } from "#server/infrastructure/school/queries/sql.ts"

type Session = Pick<Selectable<StudyRoomSessionsTable>, "id" | "course_id" | "exercise_public_ids" | "custom_questions">
type Answer = Selectable<AnswersTable>
type Question = Selectable<QuestionsTable> & { answers: Answer[] }
type Exercise = Pick<Selectable<ExercisesTable>, "title" | "statement"> & { questions: Question[] }
type Json = Record<string, unknown>
/** Ce qu'un type de question ajoute à l'énoncé, et sa correction. */
type Built = [rendered: Json, correction: Json]
/** Les questions à rendre et, à part, leur correction, aux clés du JSON que Rails a figé. */
export type StudyRoomSubject = { questions: Json[]; corrections: Record<string, Json> }

const INPUT_BY_TYPE = new Map<string, keyof typeof BUILDERS>([
  ["true_false", "choice_one"],
  ["single_choice", "choice_one"],
  ["multiple_correct_2", "choice_many"],
  ["multiple_correct_3", "choice_many"],
  ["fill_blank", "blanks_text"],
  ["numeric", "blanks_text"],
  ["select", "blanks_select"],
  ["ordering", "order"],
  ["matching", "match"],
  ["written", "long_text"],
  ["notebook", "long_text"],
])

const BUILDERS = {
  choice_one: (_: Session, { answers }: Question) => choices(answers),
  choice_many(_: Session, { answers }: Question): Built {
    const [rendered, correction] = choices(answers)
    return [{ ...rendered, pick: correction.correct.length }, correction]
  },
  blanks_text(_: Session, question: Question): Built {
    const cases = Blanks.cases(question.answers)
    const correction =
      question.question_type === "numeric"
        ? { values: cases.map(([first]) => first?.content ?? ""), tolerance: question.numeric_tolerance ?? 0 }
        : { accepted: cases.map((accepted) => accepted.map(({ content }) => content)) }
    return [{ blanks: cases.length, unit: question.unit ?? "" }, correction]
  },
  blanks_select(_: Session, { answers }: Question): Built {
    const cases = Blanks.cases(answers)
    const correct = cases.map((options) => {
      const found = options.findIndex((answer) => answer.correct)
      return found === -1 ? null : `o${found + 1}`
    })
    return [{ blanks: cases.length, blank_options: cases.map((options) => optionsOf(options)) }, { correct }]
  },
  order(session: Session, question: Question): Built {
    const shuffled = shuffle(session, question)
    return [{ options: optionsOf(shuffled) }, { order: question.answers.map((answer) => `o${shuffled.indexOf(answer) + 1}`) }]
  },
  match(session: Session, question: Question): Built {
    const shuffled = shuffle(session, question)
    const right = shuffled.map(({ match_content }, index) => ({ id: `r${index + 1}`, text: match_content ?? "" }))
    const pairs = Object.fromEntries(question.answers.map((answer, index) => [`l${index + 1}`, `r${shuffled.indexOf(answer) + 1}`]))
    return [{ options: optionsOf(question.answers, "l"), choices: right }, { pairs }]
  },
  long_text: (_: Session, { starter, criteria }: Question): Built => [{ starter: starter ?? "" }, { criteria }],
}

/** Compose le sujet figé d'une séance (ADR-0153). */
export class StudyRoomSubjectBuilder {
  async call(session: Session): Promise<StudyRoomSubject> {
    const questions: Json[] = []
    const corrections: Record<string, Json> = {}
    const add = (build: (key: string) => Built): void => {
      const key = `q${questions.length + 1}`
      const [rendered, correction] = build(key)
      questions.push(rendered)
      corrections[key] = correction
    }
    if (session.course_id === null) {
      for (const row of session.custom_questions as Json[]) add((key) => [customQuestion(row, key), {}])
      return { questions, corrections }
    }
    for (const exercise of await lessonExercises(session, session.course_id)) {
      for (const [index, question] of exercise.questions.entries()) {
        add((key) => {
          const [rendered, correction] = fromQuestion(session, question, key)
          return [index === 0 ? { ...rendered, ...heading(exercise) } : rendered, correction]
        })
      }
    }
    return { questions, corrections }
  }
}

/** La première question d'un exercice porte son titre et son énoncé. */
const heading = ({ title, statement }: Exercise): Json => ({ exercise: title, ...(isBlank(statement) ? {} : { statement }) })

/**
 * Un sujet libre n'a ni propositions ni correction : seul « Vrai ou faux » sait se rendre en choix, corrigé à la main ; les autres
 * formats restent une réponse rédigée.
 */
function customQuestion(row: Json, key: string): Json {
  const question = { key, type: row.type ?? null, input: "long_text", prompt: row.prompt ?? null, details: row.details ?? null }
  if (row.type !== "true_false") return question
  const options = ["true", "false"].map((value, index) => ({ id: `o${index + 1}`, text: t(`study_rooms.true_false_options.${value}`) }))
  return { ...question, input: "choice_one", options }
}

function fromQuestion(session: Session, question: Question, key: string): Built {
  const input = INPUT_BY_TYPE.get(question.question_type)
  if (input === undefined) throw new Error(`type de question inconnu : ${question.question_type}`)
  const [rendered, correction] = BUILDERS[input](session, question)
  return [
    { key, type: question.question_type, input, prompt: question.content, points: question.points, ...rendered },
    { ...correction, explanation: question.explanation ?? "" },
  ]
}

const optionsOf = (answers: readonly Answer[], prefix = "o") =>
  answers.map(({ content }, index) => ({ id: `${prefix}${index + 1}`, text: content }))

function choices(answers: readonly Answer[]): [rendered: Json, correction: { correct: string[] }] {
  return [{ options: optionsOf(answers) }, { correct: answers.flatMap(({ correct }, index) => (correct ? [`o${index + 1}`] : [])) }]
}

/** Le mélange d'une question est celui de la séance : le même pour tous, et jamais l'ordre de la correction. */
function shuffle(session: Session, { id, answers }: Question): Answer[] {
  const shuffled = new RubyRandom(BigInt(session.id) ^ BigInt(id)).shuffle(answers)
  const isUnchanged = shuffled.every((answer, index) => answer === answers[index])
  return isUnchanged && answers.length > 1 ? [...shuffled.slice(1), ...shuffled.slice(0, 1)] : shuffled
}

/** Les exercices publiés de la leçon, dans l'ordre choisi pour la séance, avec leurs questions et leurs réponses. */
async function lessonExercises({ exercise_public_ids }: Session, courseId: number): Promise<Exercise[]> {
  const exercises = await db()
    .selectFrom("exercises")
    .where("public_id", "=", ({ fn, val }) => fn.any(val(exercise_public_ids)))
    .where("course_id", "=", courseId)
    .where("status", "=", "published")
    .select(["id", "public_id", "title", "statement"])
    .execute()
  const ids = exercises.map(({ id }) => id)
  const questions = await db().selectFrom("questions").where("exercise_id", "=", anyId(ids)).orderBy("position").selectAll().execute()
  const answers = await db()
    .selectFrom("answers")
    .where("question_id", "=", anyId(questions.map(({ id }) => id)))
    .orderBy("position")
    .selectAll()
    .execute()
  const answersOf = Map.groupBy(answers, (answer) => answer.question_id)
  const questionsOf = Map.groupBy(questions, (question) => question.exercise_id)
  const byPublicId = new Map(
    exercises.map(({ id, public_id, title, statement }) => [
      public_id,
      { title, statement, questions: (questionsOf.get(id) ?? []).map((row) => ({ ...row, answers: answersOf.get(row.id) ?? [] })) },
    ]),
  )
  return exercise_public_ids.flatMap((publicId) => byPublicId.get(publicId) ?? [])
}
