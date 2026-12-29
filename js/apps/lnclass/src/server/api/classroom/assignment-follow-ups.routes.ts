import { RecordUsagePolicy } from "@lnclass/domain/analytics/policies/record-usage-policy"
import { RecordView } from "@lnclass/domain/analytics/use-cases/record-view"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { FillBlank } from "@lnclass/domain/assessment/entities/question-kinds/fill-blank"
import { RevealAnswersPolicy } from "@lnclass/domain/assessment/policies/reveal-answers-policy"
import { ReadClassroomPolicy } from "@lnclass/domain/classroom/policies/read-classroom-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type {
  AssignmentFollowUpModel,
  FollowUpFilter,
  FollowUpStudent,
  RemediationModel,
  RemediationQuestion,
  WeakestQuestion,
} from "#contracts/classroom/assignment-follow-ups.ts"
import { queryParam } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ClassRemediationQuery } from "#server/infrastructure/assessment/queries/class-remediation-query.ts"
import { type ComprehensionDetail, ComprehensionDetailQuery } from "#server/infrastructure/assessment/queries/comprehension-detail-query.ts"
import { ExerciseDetailQuery, type ExerciseDetailQuestion } from "#server/infrastructure/assessment/queries/exercise-detail-query.ts"
import { ExerciseRepository } from "#server/infrastructure/assessment/repositories/exercise-repository.ts"
import { type ReadableFollowUp, readFollowUp } from "./follow-up-access.ts"
import { plainText } from "./question-text.ts"

const FILTERS: readonly FollowUpFilter[] = ["pending", "done", ...Grading.BADGE_ORDER]
// Les trous d'un énoncé se lisent en pointillés, sur le tableau comme sur le cahier.
const DOTS = "……………"

export default (router: Router): void => {
  router.get("/api/classrooms/:classroom_public_id/assignments/:public_id", roles("teacher", "team"), async (c) => {
    const { actor } = c.var
    const { classroom_public_id: classroomPublicId, public_id: publicId } = c.req.param()
    const access = await readFollowUp({ actor, classroomPublicId, publicId })
    if (!access.ok) return sendResult(c, access, () => ({}))

    const { classroom, followUp } = access
    // ADR-0154 : la consultation s'écrit après les deux autorisations et la lecture du devoir.
    await new RecordView({ eventLog: new EventLogRepository(), policy: new RecordUsagePolicy(), clock: systemClock }).call({
      actor,
      object: "assignment",
      objectId: followUp.publicId,
      classroomId: classroom.id,
      assignmentId: followUp.id,
    })
    // Un filtre inconnu est ignoré.
    const asked = FILTERS.find((filter) => filter === queryParam(c, "filter")) ?? null
    const comprehension = await new ComprehensionDetailQuery().call({
      classroomPublicId: classroom.publicId,
      assignmentPublicId: followUp.publicId,
      badge: Grading.BADGE_ORDER.find((medal) => medal === asked) ?? null,
    })
    if (comprehension === null) return notFound(c)

    const filter = asked ?? (comprehension.present > comprehension.done ? "pending" : "done")
    const { done, present, category, readable, badgeCounts, trendCounts, weakestQuestion } = comprehension
    const model: AssignmentFollowUpModel = {
      classroomPublicId: classroom.publicId,
      classroomName: classroom.name,
      assignmentPublicId: followUp.publicId,
      exercisePublicId: followUp.exercisePublicId,
      exerciseTitle: followUp.exerciseTitle,
      materialShortname: followUp.materialShortname,
      questionCount: followUp.questionCount,
      dueOn: followUp.dueOn,
      assignedOn: followUp.assignedOn,
      isOverdue: followUp.dueOn !== null && followUp.dueOn < toCalendarDate(systemClock.now()),
      canRemind: actor?.isTeacher === true && followUp.pendingStudents.length > 0,
      comprehension: { done, present, category, readable, badgeCounts, trendCounts: { decline: trendCounts.decline }, weakestQuestion },
      weakestQuestions: weakestQuestions(comprehension),
      remediation: await remediation(actor, access, comprehension),
      filter,
      pendingCount: followUp.pendingStudents.length,
      students: filter === "pending" ? followUp.pendingStudents.map(pendingStudent) : comprehension.students.map(doneStudent),
    }
    return c.json(model)
  })
}

const pendingStudent = ({ publicId, displayName }: { publicId: string; displayName: string }): FollowUpStudent => ({
  publicId,
  displayName,
  done: null,
})
const doneStudent = (row: ComprehensionDetail["students"][number]): FollowUpStudent => ({
  publicId: row.publicId,
  displayName: row.displayName,
  done: {
    gradeOn20: row.badge === "none" ? null : row.grade,
    badge: row.badge,
    doneOn: row.doneOn,
    packDeliveredAt: row.packDeliveredAt?.toISOString() ?? null,
  },
})

/** De la moins à la plus réussie, à égalité l'ordre de l'énoncé ; toute la classe, jamais le filtre d'élèves. */
const weakestQuestions = ({ classQuestions }: ComprehensionDetail): WeakestQuestion[] =>
  classQuestions
    .flatMap(({ rate, ...question }) => (rate === null ? [] : [{ ...question, rate }]))
    .sort((a, b) => a.rate - b.rate || a.number - b.number)
    .map(({ number, content, correct, answered }) => ({ number, content: plainText(content), correct, answered }))

/**
 * L'exercice de la même fiche à reprendre en classe : ses lacunes se lisent sous ReadClassroomPolicy (ADR-0101 §4.4), sa correction
 * sous RevealAnswersPolicy. Sans l'un des deux droits, la section n'existe pas : jamais une remédiation sans sa correction.
 */
async function remediation(
  actor: Actor | null,
  { classroom, followUp }: ReadableFollowUp,
  { classQuestions }: ComprehensionDetail,
): Promise<RemediationModel | null> {
  const access = new ReadClassroomPolicy().call({ actor, classroom })
  const proposal = await new ClassRemediationQuery().call({
    classroomPublicId: classroom.publicId,
    assignmentPublicId: followUp.publicId,
    rates: classQuestions.map(({ rate }) => rate),
    showRoster: access.ok && access.value.showRoster,
  })
  if (proposal === null) return null
  const exercise = await new ExerciseRepository().findByPublicId({ publicId: proposal.exercisePublicId })
  if (exercise === null || !new RevealAnswersPolicy().call({ actor, exercise }).ok) return null
  const detail = await new ExerciseDetailQuery().call({ publicId: exercise.publicId, reveal: true })
  if (!detail || detail.questions.length === 0) return null

  const { exerciseTitle, targets, essentialName, gapCount, present, pitfall } = proposal
  return { exerciseTitle, targets, essentialName, gapCount, present, pitfall, questions: detail.questions.map(corrected) }
}

const corrected = ({ kindName, content, explanation, numericTolerance, answers }: ExerciseDetailQuestion): RemediationQuestion => ({
  kindName,
  content: kindName === "fill_blank" || kindName === "select" ? content.replace(FillBlank.MARKER, DOTS) : plainText(content),
  explanation,
  numericTolerance,
  answers: answers.map(({ content: answer, correct, matchContent }) => ({ content: answer, correct, matchContent })),
})
