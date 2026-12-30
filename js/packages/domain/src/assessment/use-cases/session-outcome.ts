import { Event } from "../../analytics/entities/event.ts"
import type { EventLogPort } from "../../analytics/ports/event-log-port.ts"
import { Assignable } from "../../classroom/entities/assignable.ts"
import type { AssignmentRepositoryPort } from "../../classroom/ports/assignment-repository-port.ts"
import type { MembershipRepositoryPort } from "../../classroom/ports/membership-repository-port.ts"
import type { Exercise } from "../entities/exercise.ts"
import type { ExerciseSession } from "../entities/exercise-session.ts"
import { GapDecision } from "../entities/gap-decision.ts"
import { type BadgeLevel, Grading } from "../entities/grading.ts"
import type { Question } from "../entities/question.ts"
import type { BadgeRepositoryPort } from "../ports/badge-repository-port.ts"
import type { KnowledgeGapRepositoryPort } from "../ports/knowledge-gap-repository-port.ts"

/** Les suites d'une copie terminée, communes à la clôture en ligne et à la copie rendue hors ligne. */

type GradedAttempt = { readonly questionId: number; readonly correct: boolean; readonly blankResults?: readonly boolean[] }

/**
 * Le score en points des seules questions corrigées automatiquement : une réponse rédigée ou un cahier ne compte jamais, une
 * question sans tentative est fausse, une tentative d'une autre question est ignorée (menace I11).
 */
export function scorePercent(questions: readonly Question[], attempts: readonly GradedAttempt[]): number {
  const byQuestion = new Map(attempts.map(({ questionId, correct, blankResults = [] }) => [questionId, { correct, blankResults }]))
  return Grading.pointsPercent(
    questions
      .filter((question) => question.isAutoGraded)
      .map((question) => [question.points, Grading.share(question, byQuestion.get(question.id) ?? null)]),
  )
}

/**
 * Les réponses données, plus les questions du cahier, qui n'ont aucun champ. Au moins une : la copie est traitée. Le même compte
 * que les requêtes des médailles, qui le relisent pour les écrans.
 */
export const answeredCount = (questions: readonly Question[], attempts: readonly { readonly unanswered: boolean }[]): number =>
  attempts.filter((attempt) => !attempt.unanswered).length + questions.filter((question) => question.kind?.INPUT === "none").length

type OutcomePorts = { badges: BadgeRepositoryPort; gaps: KnowledgeGapRepositoryPort }
type Outcome = { session: ExerciseSession; score: number; answered: number; questionCount: number; essentialId: number | null; now: Date }

/** Médaille, puis lacune ouverte, comptée ou levée. earnedNow : le badge de l'élève vient de monter. */
export async function settle(ports: OutcomePorts, outcome: Outcome): Promise<{ medal: BadgeLevel | null; earnedNow: boolean }> {
  const { score, answered, questionCount } = outcome
  const earned = Grading.isMedalEarned(score, { answered, questionCount })
  const medal = Grading.sessionMedal(score, { earned })
  const earnedNow = await award(ports.badges, outcome.session, medal, outcome.now)
  await settleGap(ports.gaps, outcome)
  return { medal, earnedNow }
}

/** Un badge ne monte que vers un palier strictement supérieur (ADR-0033). */
async function award(badges: BadgeRepositoryPort, session: ExerciseSession, level: BadgeLevel | null, now: Date): Promise<boolean> {
  const { studentId, exerciseId } = session
  const current = await badges.find({ studentId, exerciseId })
  if (level === null || !Grading.isUpgrade(current?.level ?? null, level)) return false

  await badges.upsert({ badge: { studentId, exerciseId, sessionId: session.id, level, awardedAt: now } })
  return true
}

/** ADR-0043 : ouverte ou comptée sous l'Or (Bronze, Argent), résolue à l'Or ; une copie vide ne fait rien. */
async function settleGap(gaps: KnowledgeGapRepositoryPort, { session, essentialId, score, answered, now }: Outcome): Promise<void> {
  if (essentialId === null) return

  const { studentId, id: sessionId, kind: sessionKind } = session
  const pendingGap = await gaps.pendingFor({ studentId, essentialId })
  const decision = GapDecision.call({ scorePercent: score, pendingGap, sessionKind, treated: answered > 0 })
  if (decision === "open") await gaps.open({ studentId, essentialId, sourceSessionId: sessionId, at: now })
  if (decision === "none" || decision === "open" || !pendingGap) return
  if (decision === "increment") await gaps.increment({ id: pendingGap.id })
  else await gaps.resolve({ id: pendingGap.id, status: decision, sessionId, at: now })
}

/**
 * exercise_completed (clé done:<séance>) puis active_day du jour d'Abidjan. Durée = fin − premier démarrage de la séance (une
 * séance reprise compte son temps total, pause comprise). Le journal ne fait jamais échouer la copie (l'adaptateur rend false).
 */
export async function logCompletion(
  log: Pick<EventLogPort, "record">,
  fact: {
    session: ExerciseSession
    schoolId: number | null
    classroomId: number | null
    medal: BadgeLevel | null
    score: number
    completedAt: Date
  },
): Promise<void> {
  const { session, schoolId, classroomId, medal, score, completedAt } = fact
  const who = { userId: session.studentId, role: "student", schoolId, classroomId } as const
  const seconds = Math.trunc((completedAt.getTime() - session.startedAt.getTime()) / 1000)
  await log.record({
    event: new Event({
      ...who,
      name: "exercise_completed",
      occurredAt: completedAt,
      dedupKey: `done:${session.publicId}`,
      properties: {
        exercise_id: session.exerciseId,
        medal,
        score,
        duration_s: Math.max(seconds, 0),
        assigned: session.classroomAssignmentId !== null,
      },
    }),
  })
  await log.record({ event: Event.activeDay({ ...who, at: completedAt }) })
}

/** Ce qu'il faut de la classe pour rattacher une copie à un devoir. */
export type ClassroomPorts = {
  memberships: Pick<MembershipRepositoryPort, "primaryFor">
  assignments: Pick<AssignmentRepositoryPort, "activeFor">
}

/** L'assignation active de l'exercice dans la classe principale (active) de l'élève (ADR-0048), sinon rien. */
export async function activeAssignmentId(ports: ClassroomPorts, studentId: number, exercise: Exercise): Promise<number | null> {
  const membership = await ports.memberships.primaryFor({ studentId })
  if (!membership?.isClassroomActive) return null

  const assignable = new Assignable({ type: "Exercise", id: exercise.id, key: exercise.publicId })
  const assignment = await ports.assignments.activeFor({ classroomId: membership.classroomId, assignable })
  return assignment?.id ?? null
}
