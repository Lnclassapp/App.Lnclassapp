import type { Assignment } from "../../classroom/entities/assignment.ts"
import type { Membership } from "../../classroom/entities/membership.ts"
import type { AssignmentRepositoryPort } from "../../classroom/ports/assignment-repository-port.ts"
import type { MembershipRepositoryPort } from "../../classroom/ports/membership-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { type Failure, failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import { CopyInput } from "../dtos/copy-input.ts"
import { AnswerShuffle } from "../entities/answer-shuffle.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { Question } from "../entities/question.ts"
import type { StartSessionPolicy } from "../policies/start-session-policy.ts"
import type { ExerciseRepositoryPort } from "../ports/exercise-repository-port.ts"
import type { PendingAssignmentRepositoryPort } from "../ports/pending-assignment-repository-port.ts"
import { Rollback, rolledBack } from "./rollback.ts"
import type { StartExerciseSession } from "./start-exercise-session.ts"
import type { SubmitExerciseCopy, SubmittedCopy } from "./submit-exercise-copy.ts"

type Dependencies = {
  start: Pick<StartExerciseSession, "call">
  submit: Pick<SubmitExerciseCopy, "call">
  exercises: Pick<ExerciseRepositoryPort, "findByPublicId">
  /** Un élève lit un exercice publié. */
  policy: Pick<StartSessionPolicy, "call">
  pending: PendingAssignmentRepositoryPort
  /** Les ports de la classe, pour « Rendre à l'enseignant ». */
  assignments: Pick<AssignmentRepositoryPort, "findByPublicId">
  memberships: Pick<MembershipRepositoryPort, "primaryFor">
  transaction: TransactionPort
}

type Input = {
  actor: Actor | null
  exercisePublicId: string
  /** { "<question_id>": { display_order: [indices de la feuille], response_text } } tel que posté par la feuille. */
  answers: unknown
  /**
   * « Rendre à l'enseignant » depuis « Ma classe » (CA-16) : l'assignation doit être active, de la classe principale de l'élève,
   * porter cet exercice et ne pas être déjà rendue ; la copie s'y rattache. Sans lui, la vérification est un entraînement :
   * refusée tant que le devoir est à rendre (CA-17), jamais rattachée.
   */
  assignmentPublicId?: string | null
}

type Fields = Readonly<Record<string, unknown>>

export class CheckExerciseOnSheet {
  /** La graine de l'ordre d'affichage de la feuille (ordre, relier), la même que PrepareSheetsQuery, qui la montre avant toute session. */
  static readonly SHEET_SEED = 0

  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * → SubmittedCopy | not_found (exercice absent ou archivé) | forbidden
   *   | conflict (["paused"] et resume_at ; ["assigned_pending"] : le devoir est à rendre depuis « Ma classe » ; ["assignment_closed"] :
   *     le devoir donné n'est plus à rendre ; ["exercise_archived"], ["session_closed"], ["already_answered"], rendus par la copie)
   *   | invalid (copie illisible)
   */
  async call({ actor, exercisePublicId, answers, assignmentPublicId = null }: Input): Promise<Result<SubmittedCopy>> {
    const exercise = await this.#deps.exercises.findByPublicId({ publicId: exercisePublicId })
    if (!exercise) return failure("not_found")

    const allowed = this.#deps.policy.call({ actor, exercise })
    if (!allowed.ok) return allowed.errors.base?.includes("not_published") ? failure("not_found") : allowed
    if (!actor) return failure("forbidden")

    const handingIn = assignmentPublicId !== null
    const assignment = handingIn ? await this.#deps.assignments.findByPublicId({ publicId: assignmentPublicId }) : null
    const refusal = handingIn ? await this.#refuseHandIn(actor, exercise, assignment) : await this.#refusePractice(actor, exercise)
    if (refusal) return refusal

    return rolledBack(() => this.#deps.transaction.call(() => this.#check(actor, exercise, answers, assignment)))
  }

  async #refusePractice(actor: Actor, exercise: Exercise): Promise<Failure | null> {
    return (await this.#isToHandIn(actor, exercise)) ? failure("conflict", { base: ["assigned_pending"] }) : null
  }

  async #refuseHandIn(actor: Actor, exercise: Exercise, assignment: Assignment | null): Promise<Failure | null> {
    const membership = await this.#deps.memberships.primaryFor({ studentId: actor.userId })
    if (!assignment || !membership || !isOwnAssignment(assignment, membership, exercise)) return failure("forbidden")

    const open = assignment.isActive && membership.isClassroomActive && (await this.#isToHandIn(actor, exercise))
    return open ? null : failure("conflict", { base: ["assignment_closed"] })
  }

  async #isToHandIn(actor: Actor, { publicId }: Exercise): Promise<boolean> {
    const input = { studentId: actor.userId, exercisePublicIds: [publicId] }
    return (await this.#deps.pending.pendingExercisePublicIds(input)).has(publicId)
  }

  /** assignment : le devoir vérifié (null pour un entraînement). */
  async #check(actor: Actor, exercise: Exercise, answers: unknown, assignment: Assignment | null): Promise<Result<SubmittedCopy>> {
    const started = await this.#deps.start.call({
      actor,
      exercisePublicId: exercise.publicId,
      restart: true,
      attachAssignment: assignment !== null,
    })
    if (!started.ok) return started

    // Le devoir a pu être retiré entre la vérification et l'ouverture : une copie « rendue » sans rattachement serait perdue pour l'enseignant.
    const { id: sessionId, publicId: sessionPublicId, classroomAssignmentId } = started.value
    if (assignment && classroomAssignmentId !== assignment.id) throw new Rollback(failure("conflict", { base: ["assignment_closed"] }))

    const dto = new CopyInput({ sessionPublicId, answers: inSessionOrder(exercise, sessionId, answers) })
    const submitted = await this.#deps.submit.call({ actor, dto })
    if (!submitted.ok) throw new Rollback(submitted)

    return submitted
  }
}

const isOwnAssignment = (assignment: Assignment, membership: Membership, exercise: Exercise): boolean =>
  assignment.classroomId === membership.classroomId && assignment.assignable.key === exercise.publicId

const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * La feuille poste le rang de chaque proposition dans SON ordre ; la copie lit les indices de l'ordre de la session (AnswerShuffle,
 * ADR-0091 §4.4). Sans cette traduction, la bonne réponse serait corrigée à côté.
 */
function inSessionOrder(exercise: Exercise, sessionId: number, answers: unknown): unknown {
  if (!isFields(answers)) return answers

  const questions = new Map(exercise.questions.map((question) => [String(question.id), question]))
  return Object.fromEntries(
    Object.entries(answers).map(([key, fields]) => {
      const question = questions.get(key)
      return [key, question && isFields(fields) ? reorder(question, sessionId, fields) : fields]
    }),
  )
}

/** Integer(texte, 10) de Ruby : signe, espaces de bord et « _ » entre deux chiffres admis. */
const RUBY_INTEGER = /^\s*[+-]?\d+(?:_\d+)*\s*$/

function reorder(question: Question, sessionId: number, fields: Fields): Fields {
  const posted = [fields.display_order ?? []].flat()
  if (posted.length === 0) return fields

  const sheet = sheetOrder(question)
  const here = shuffledOrder(question, sessionId, question.kind?.INPUT === "display_order")
  const indices = posted.map((value) => {
    const text = String(value ?? "")
    const id = RUBY_INTEGER.test(text) ? sheet[Number(text.replaceAll("_", ""))] : undefined
    return id === undefined ? null : String(here.indexOf(id))
  })
  return indices.includes(null) ? fields : { ...fields, display_order: indices }
}

/** Ordre et relier : le mélange de la graine de la feuille ; les autres types (choix, liste) : l'ordre des positions. */
const sheetOrder = (question: Question): readonly number[] =>
  question.kind?.INPUT === "display_order" ? shuffledOrder(question, CheckExerciseOnSheet.SHEET_SEED, true) : question.idsByPosition

/** Comme gradeAnswer. */
const shuffledOrder = (question: Question, sessionId: number, avoidSolution: boolean): readonly number[] =>
  AnswerShuffle.for({
    sessionId,
    questionId: question.id,
    ids: question.answerIds,
    avoid: avoidSolution ? question.idsByPosition : null,
  })
