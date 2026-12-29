import type { Exercise } from "@lnclass/domain/assessment/entities/exercise"
import type { ExerciseSession } from "@lnclass/domain/assessment/entities/exercise-session"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { RestartPause } from "@lnclass/domain/assessment/entities/restart-pause"
import { ReadSessionPolicy } from "@lnclass/domain/assessment/policies/read-session-policy"
import { RevealCorrectionPolicy } from "@lnclass/domain/assessment/policies/reveal-correction-policy"
import { StartSessionPolicy } from "@lnclass/domain/assessment/policies/start-session-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { OwnerResult, ReaderResult, ReviewQuestionModel, SessionResultModel } from "#contracts/assessment/session-results.ts"
import { behavior } from "#server/api/analytics/behavior.ts"
import { refuseOutOfLevel } from "#server/api/catalog/reads-own-level.ts"
import { pushInvitation } from "#server/api/communication/push-invitation.ts"
import { queryParam } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { RemediationProposalsQuery } from "#server/infrastructure/assessment/queries/remediation-proposals-query.ts"
import {
  type ReviewQuestion,
  SessionResultQuery,
  type SessionResultRow,
} from "#server/infrastructure/assessment/queries/session-result-query.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { StudentAssignedSheetsQuery } from "#server/infrastructure/classroom/queries/student-assigned-sheets-query.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"

/** L'ancre de la feuille d'où vient l'élève : jamais autre chose que ces caractères. */
const SHEET_ANCHOR = /^[a-z0-9_-]{1,255}$/

export default (router: Router): void => {
  // AS-11 à AS-13 : l'élève propriétaire, l'enseignant d'une de ses classes actives et l'équipe.
  router.get("/api/sessions/:public_id/result", signedIn(), async (c) => {
    const { actor } = c.var
    const session = await new ExerciseSessionRepository().findByPublicId({ publicId: c.req.param("public_id") })
    if (!session) return notFound(c)
    const allowed = new ReadSessionPolicy().call({ actor, session, teachesStudent: await teaches(actor, session.studentId) })
    return sendResult(c, allowed, () => result(c, actor, session))
  })
}

const teaches = async ({ isTeacher, userId, schoolId }: Actor, studentId: number): Promise<boolean> =>
  isTeacher && (await new SessionResultQuery().teachesStudent({ studentId, teacherId: userId, schoolId }))

async function result(c: AppContext, actor: Actor, session: ExerciseSession): Promise<Response> {
  const { publicId, exerciseId } = session
  // Après ReadSessionPolicy : l'élève ne relit pas son résultat d'un exercice hors de son niveau ; l'enseignant et l'équipe, si.
  const refusal = await refuseOutOfLevel(c, { exerciseId })
  if (refusal) return refusal
  const isOwner = session.studentId === actor.userId
  // La page de la copie est celle de l'élève : pour l'enseignant et l'équipe, pas de résultat encore.
  if (!session.isCompleted) return isOwner ? redirectTo(c, `/sessions/${publicId}`) : notFound(c)

  const exercise = await new ExerciseRepository().find({ id: exerciseId })
  if (!exercise) return notFound(c)
  // ADR-0115 : sans l'accord de la policy, la query ne lit ni bonnes réponses ni corrigés types.
  const reveal = new RevealCorrectionPolicy().call({ actor, exercise, session }).ok
  const row = await new SessionResultQuery().call({ publicId, reveal })
  if (!row) return notFound(c)
  if (isOwner && reveal) await recordCorrectionOpened(actor, session, row)

  const owner = isOwner ? await ownerResult(c, actor, session, row) : null
  const canRestart = !owner?.resumeAt && canStart(actor, exercise)
  return c.json<SessionResultModel>({
    sessionPublicId: publicId,
    exercise: { publicId: row.exercise.publicId, title: row.exercise.title },
    statementBlocks: Array.isArray(row.exercise.statementBlocks) ? row.exercise.statementBlocks : [],
    courseSlug: row.courseSlug,
    essential: row.essential && { slug: row.essential.slug, name: row.essential.name },
    gradeOn20: row.badgeLevel === null || row.points.graded === 0 ? null : row.gradeOn20,
    badgeLevel: row.badgeLevel,
    earnedNow: row.earnedNow,
    appreciation: row.appreciation.level,
    weakNumbers: row.appreciation.weakNumbers,
    manualPoints: row.points.manual,
    isPerfect: Grading.isPerfect(row.scorePercent),
    canRestart,
    isRevealed: reveal,
    review: row.review.map(reviewQuestion),
    owner,
    reader: isOwner ? null : readerResult(row),
  })
}

const canStart = (actor: Actor, exercise: Exercise): boolean => new StartSessionPolicy().call({ actor, exercise }).ok

/** L'élève lit la correction de sa propre copie : écrit une fois par copie ; la page ne dépend pas du journal. */
async function recordCorrectionOpened(actor: Actor, session: ExerciseSession, { badgeLevel }: SessionResultRow): Promise<void> {
  const { publicId: sessionPublicId, exerciseId, studentId } = session
  const membership = await new MembershipRepository().primaryFor({ studentId })
  await behavior().correctionOpened({
    actor,
    sessionPublicId,
    exerciseId,
    medal: badgeLevel,
    classroomId: membership?.classroomId ?? null,
  })
}

async function ownerResult(c: AppContext, actor: Actor, session: ExerciseSession, row: SessionResultRow): Promise<OwnerResult> {
  const { progress, scorePercent } = row
  const asked = queryParam(c, "return_to")
  // Deux cibles de retour, jamais une adresse libre.
  const returnTo = asked === "sheet" || asked === "class" ? asked : null
  const anchor = queryParam(c, "sheet") ?? ""
  const completions = await new ExerciseSessionRepository().recentCompletions({
    studentId: session.studentId,
    exerciseId: session.exerciseId,
  })
  return {
    cheer: Grading.reaches(scorePercent, Grading.MASTERY_THRESHOLD) ? "success" : "error",
    progress: progress && {
      trend: progress.trend,
      firstGrade: progress.firstGrade,
      bestGrade: progress.bestGrade,
      currentGrade: progress.currentGrade,
      currentMedal: progress.currentMedal,
      medalDebut: progress.medalDebut,
    },
    gapOutcome: row.gapOutcome,
    proposedExercise: await proposedExercise(actor, row),
    resumeAt: RestartPause.resumeAt({ completions, now: new Date() })?.toISOString() ?? null,
    returnTo,
    sheet: returnTo && SHEET_ANCHOR.test(anchor) ? await sheetOf(actor, row, returnTo, anchor) : null,
    invitation: await pushInvitation(c, actor, scorePercent),
  }
}

/** Une feuille ne compte que si elle porte l'exercice de la copie ; retirée ou d'une autre classe, les boutons d'avant. */
async function sheetOf(actor: Actor, row: SessionResultRow, returnTo: "sheet" | "class", anchor: string): Promise<OwnerResult["sheet"]> {
  const { publicId } = row.exercise
  const sheet =
    returnTo === "sheet"
      ? (await new PrepareSheetsQuery().call({ courseSlug: row.courseSlug, actor })).sheet(anchor)
      : await new StudentAssignedSheetsQuery().sheet({ actor, domId: anchor })
  if (!sheet?.exercises.some((exercise) => exercise.publicId === publicId)) return { anchor, isFound: false, next: null }
  return { anchor, isFound: true, next: sheet.nextOpen({ after: publicId })?.publicId ?? null }
}

/** La copie qui ouvre ou laisse une fiche à revoir propose l'exercice de la fiche ; une fiche levée, rien. */
async function proposedExercise(actor: Actor, { essential, gapOutcome }: SessionResultRow): Promise<string | null> {
  if (!essential || (gapOutcome !== "opened" && gapOutcome !== "still_pending")) return null
  const proposals = await new RemediationProposalsQuery().call({ studentId: actor.userId, essentialSlugs: [essential.slug] })
  return proposals.get(essential.slug)?.exercisePublicId ?? null
}

const readerResult = ({ points, completedAt, receivedAt, packDeliveredAt, ...row }: SessionResultRow): ReaderResult => ({
  studentName: row.studentName,
  correctCount: row.correctCount,
  questionCount: row.questionCount,
  points: points.weighted ? { earned: points.earned, graded: points.graded } : null,
  received: receivedAt && completedAt && { completedAt: completedAt.toISOString(), receivedAt: receivedAt.toISOString() },
  packDeliveredAt: packDeliveredAt?.toISOString() ?? null,
})

function verdictOf({ isAutoGraded, unanswered, correct }: ReviewQuestion): ReviewQuestionModel["verdict"] {
  if (!isAutoGraded) return "compare"
  if (unanswered || correct === null) return "unanswered"
  return correct ? "correct" : "wrong"
}

const reviewQuestion = (question: ReviewQuestion): ReviewQuestionModel => ({
  number: question.number,
  kind: question.kindName ?? "choice",
  content: question.content,
  verdict: verdictOf(question),
  isHinted: question.hinted,
  explanation: question.explanation,
  responseText: question.responseText,
  answers: question.answers.map(({ content, selected, correct }) => ({ content, selected, correct })),
  pairs: question.pairs.map(({ left, right }) => ({ left, right })),
  solution: question.solution,
  tolerance: question.numericTolerance,
  unit: question.unit,
  criteria: question.criteria,
  blanks: question.isMultiBlank
    ? {
        responses: question.blankResponses,
        results: question.blankResults,
        solutions: question.blankSolutions,
        earned: question.earnedPoints,
        total: question.points,
      }
    : null,
})
