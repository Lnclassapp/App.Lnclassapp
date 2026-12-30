import type { Exercise } from "@lnclass/domain/assessment/entities/exercise"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { RestartPause } from "@lnclass/domain/assessment/entities/restart-pause"
import { RevealAnswersPolicy } from "@lnclass/domain/assessment/policies/reveal-answers-policy"
import { StartSessionPolicy } from "@lnclass/domain/assessment/policies/start-session-policy"
import type { Figure } from "@lnclass/domain/catalog/entities/figure"
import { ManageContentPolicy } from "@lnclass/domain/catalog/policies/manage-content-policy"
import { ReadPublishedPolicy } from "@lnclass/domain/catalog/policies/read-published-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { FigureModel } from "#contracts/assessment/exercise-sessions.ts"
import type { ExerciseModel, SheetQuestion } from "#contracts/assessment/exercises.ts"
import { refuseOutOfLevel } from "#server/api/catalog/reads-own-level.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import {
  ExerciseDetailQuery,
  type ExerciseDetailQuestion,
  type ExerciseDetailRow,
} from "#server/infrastructure/assessment/queries/exercise-detail-query.ts"
import { ExerciseProgressQuery, type ExerciseProgressRow } from "#server/infrastructure/assessment/queries/exercise-progress-query.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { CatalogAssignmentTargetsQuery, stateKey } from "#server/infrastructure/classroom/queries/catalog-assignment-targets-query.ts"

const CHOICE_KINDS = ["choice", "select"]

export default (router: Router): void => {
  // AS-02 : la feuille de l'exercice ; les bonnes réponses à l'enseignant et à l'équipe, jamais à l'élève (AS-39).
  router.get("/api/exercises/:public_id", signedIn(), async (c) => {
    const { actor } = c.var
    const publicId = c.req.param("public_id")
    const exercise = await new ExerciseRepository().findByPublicId({ publicId })
    if (!exercise) return notFound(c)
    const refusal = await refuseOutOfLevel(c, { exercisePublicId: publicId })
    if (refusal) return refusal
    return sendResult(c, new ReadPublishedPolicy().call({ actor, content: exercise }), async () => {
      const reveal = new RevealAnswersPolicy().call({ actor, exercise }).ok
      const detail = await new ExerciseDetailQuery().call({ publicId, reveal })
      return detail ? c.json<ExerciseModel>(await exerciseModel(detail, { actor, exercise, reveal })) : notFound(c)
    })
  })
}

type Reading = { actor: Actor; exercise: Exercise; reveal: boolean }

async function exerciseModel({ exercise: shown, ...detail }: ExerciseDetailRow, reading: Reading): Promise<ExerciseModel> {
  const { actor, exercise, reveal } = reading
  const { questions } = detail
  return {
    publicId: shown.publicId,
    title: shown.title,
    type: shown.exerciseType,
    course: { slug: detail.course.slug, name: detail.course.name },
    essential: detail.essential,
    statement: shown.statement?.trim() ? shown.statement : "",
    statementBlocks: Array.isArray(shown.statementBlocks) ? shown.statementBlocks : [],
    figure: detail.figure && figureModel(detail.figure),
    questions: questions.map((question, index) => sheetQuestion(question, index + 1, reveal)),
    scale: questions.some(({ points }) => points !== 1) ? totalOf(questions) : null,
    status: new ManageContentPolicy().call({ actor }).ok ? exercise.status : null,
    progress: new StartSessionPolicy().call({ actor, exercise }).ok ? await progressOf(actor.userId, exercise.id) : null,
    targets: actor.isTeacher && exercise.isPublished ? await targetsOf(actor, detail.course.slug, shown.publicId) : null,
  }
}

const figureModel = ({ kind, params, controls, description }: Figure): FigureModel => ({ kind, params, controls, description })
// Une somme de décimaux, sans la poussière des flottants.
const totalOf = (questions: readonly ExerciseDetailQuestion[]): number =>
  Number(questions.reduce((sum, { points }) => sum + points, 0).toPrecision(15))

function sheetQuestion(question: ExerciseDetailQuestion, number: number, reveal: boolean): SheetQuestion {
  const { explanation, criteria, numericTolerance } = question
  const kind = question.kindName ?? "choice"
  const isChoice = CHOICE_KINDS.includes(kind)
  return {
    number,
    kind,
    type: question.questionType,
    content: question.content,
    answers: isChoice ? question.answers.map(({ content, correct }) => ({ content, correct })) : [],
    items: question.items.map(({ index, content }) => ({ index, content: content ?? "" })),
    prompts: question.prompts,
    image: question.image,
    unit: question.unit,
    starter: question.starter,
    correction: reveal
      ? {
          explanation,
          criteria,
          answers: isChoice ? [] : question.answers.map(({ content, matchContent }) => ({ content, matchContent })),
          numericTolerance,
        }
      : null,
  }
}

async function progressOf(studentId: number, exerciseId: number): Promise<ExerciseModel["progress"]> {
  const progress = await new ExerciseProgressQuery().call({ studentId, exerciseId })
  const completions = await new ExerciseSessionRepository().recentCompletions({ studentId, exerciseId })
  return {
    startedSessionPublicId: progress.startedSessionPublicId,
    isDone: progress.completedCount > 0,
    best: bestOf(progress),
    // ADR-0115 : en pause de « Recommencer » sur cet exercice.
    resumeAt: RestartPause.resumeAt({ completions, now: new Date() })?.toISOString() ?? null,
  }
}

/** null, jamais fait ; gradeOn20 null, « À refaire ». */
const bestOf = ({ completedCount, bestScorePercent: score, badgeLevel: level }: ExerciseProgressRow) =>
  completedCount === 0 ? null : { gradeOn20: score === null || level === null ? null : Grading.gradeOn20(score), level }

/** UDR-0069 §3.8 : l'enseignant seul ; l'équipe n'a pas de classe, l'élève n'assigne pas. */
async function targetsOf(actor: Actor, courseSlug: string, exercisePublicId: string): Promise<ExerciseModel["targets"]> {
  const { userId: teacherId, schoolId } = actor
  const query = new CatalogAssignmentTargetsQuery()
  const targets = await query.call({ teacherId, schoolId, courseSlug, exercisePublicIds: [exercisePublicId] })
  if (!targets) return null
  return {
    level: targets.scopeLabel,
    classrooms: targets.classrooms.map(({ publicId, name, needsSessionDays }) => {
      const state = targets.states.get(stateKey(publicId, exercisePublicId))
      return { publicId, name, needsSessionDays, assignmentPublicId: state?.assignmentPublicId ?? null, dueOn: state?.dueOn ?? null }
    }),
  }
}
