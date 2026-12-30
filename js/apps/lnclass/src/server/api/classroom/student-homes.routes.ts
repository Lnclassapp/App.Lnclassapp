import { RestartPause } from "@lnclass/domain/assessment/entities/restart-pause"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type {
  HomeExercise,
  HomeHistoryModel,
  HomeNextStep,
  HomeSubject,
  StudentHome,
  StudentHomeModel,
  StudentWithoutClassroom,
} from "#contracts/classroom/student-homes.ts"
import { t } from "#i18n/server.ts"
import { announcementCarousel } from "#server/api/communication/announcement-cards.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { StudentArchiveQuery } from "#server/infrastructure/classroom/queries/student-archive-query.ts"
import {
  type StudentHomeExerciseRow,
  type StudentHomeNextStep,
  StudentHomeQuery,
  type StudentHomeQueryRow,
  type StudentHomeSessionRow,
  type StudentHomeSubjectRow,
} from "#server/infrastructure/classroom/queries/student-home-query.ts"
import { InboxQuery } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import { teacherSignupUrl } from "./teacher-signup-url.ts"

/** « Mes matières » : deux rangées de quatre au plus. */
const MAX_SUBJECTS = 8
const HISTORY_ROWS = 3
/** L'heure du dernier retrait déjà annoncé, dans la session : il n'est dit qu'une fois. */
const REMOVAL_NOTICE = "removal_noticed_at"

export default (router: Router): void => {
  router.get("/api/students", roles("student"), async (c) => {
    const { actor } = c.var
    const studentId = actor.userId
    const at = new Date()
    const { status, daysLeft } = await new StudentAccessQuery().call({ studentId, at })
    const row = await new StudentHomeQuery().call({ studentId })
    const common = { today: toCalendarDate(at), access: { status, daysLeft }, announcements: await announcements(actor, at) }
    return c.json<StudentHomeModel>(
      row
        ? { ...common, subjects: subjects(row.subjects, row.lateMaterialSlugs), home: home(c, row), withoutClassroom: null }
        : {
            ...common,
            subjects: subjects(await new StudentHomeQuery().levelSubjects({ studentId })),
            home: null,
            withoutClassroom: await withoutClassroom(c, studentId),
          },
    )
  })

  router.get("/api/students/recent-activity", roles("student"), async (c) => {
    const studentId = c.var.actor.userId
    const now = new Date()
    const query = new StudentHomeQuery()
    // La copie que la carte reprend sort de l'historique ; les autres y restent.
    const cardSession = (await query.call({ studentId }))?.nextStep.sessionPublicId
    const sessions = (await query.recentSessions({ studentId })).filter(({ publicId }) => publicId !== cardSession)
    const shown = sessions.slice(0, HISTORY_ROWS)
    const paused = await pausedExerciseIds(studentId, shown.filter(isCompleted), now)
    return c.json<HomeHistoryModel>({
      today: toCalendarDate(now),
      sessions: shown.map((session) => ({
        publicId: session.publicId,
        exercisePublicId: session.exercisePublicId,
        exerciseTitle: session.exerciseTitle,
        materialName: session.materialName,
        materialSlug: session.materialSlug,
        scorePercent: session.scorePercent,
        medal: session.medal,
        day: toCalendarDate(session.lastAt),
        inProgress: session.status === "started",
        answeredCount: session.answeredCount,
        questionCount: session.questionCount,
        canRedo: isCompleted(session) && !paused.has(session.exerciseId),
      })),
      moreCount: sessions.slice(HISTORY_ROWS).filter(isCompleted).length,
    })
  })
}

const isCompleted = ({ status }: StudentHomeSessionRow): boolean => status === "completed"

/** ADR-0115 : les exercices en pause de « Recommencer », lus en une requête ; la règle reste RestartPause. */
async function pausedExerciseIds(studentId: number, sessions: StudentHomeSessionRow[], now: Date): Promise<Set<number>> {
  const exerciseIds = [...new Set(sessions.map(({ exerciseId }) => exerciseId))]
  const completions = await new ExerciseSessionRepository().recentCompletionsByExercise({ studentId, exerciseIds })
  return new Set([...completions].filter(([, times]) => RestartPause.resumeAt({ completions: times, now })).map(([id]) => id))
}

async function announcements(actor: Actor, now: Date) {
  const reader = await new ReadableMessages().readerFor({ actor })
  return announcementCarousel(await new InboxQuery().carousel({ reader, now }), actor)
}

const subjects = (rows: StudentHomeSubjectRow[], lateSlugs: string[] = []): HomeSubject[] =>
  rows.slice(0, MAX_SUBJECTS).map(({ slug, name }) => ({ slug, name, late: lateSlugs.includes(slug) }))

/** L'exercice de la carte sort de « À faire » : une porte par action. */
const home = (c: AppContext, row: StudentHomeQueryRow): StudentHome => ({
  classroomName: row.classroomName,
  schoolName: row.schoolName,
  schoolLabel: row.schoolSigle ?? row.schoolName,
  daysWorked: row.streak.days,
  activated: row.activated,
  nextStep: nextStep(row.nextStep),
  toDo: row.assignedExercises
    .filter(({ publicId, completedCount }) => publicId !== row.nextStep.exercise?.publicId && completedCount === 0)
    .map(({ publicId, title, materialName, dueOn }) => ({ publicId, title, materialName, dueOn })),
  teacherSignupUrl: row.hasTeacher ? null : teacherSignupUrl(c),
})

const nextStep = ({ review, ...step }: StudentHomeNextStep): HomeNextStep => ({
  state: step.state,
  exercise: step.exercise && exercise(step.exercise),
  assigner: step.assigner && { gender: step.assigner.gender, lastName: step.assigner.lastName },
  otherLateCount: step.otherLateCount,
  recommended: step.recommended && exercise(step.recommended),
  review: review && {
    essentialName: review.essentialName,
    essentialSlug: review.essentialSlug,
    courseSlug: review.courseSlug,
    materialName: review.materialName,
  },
  doneCount: step.doneCount,
  totalCount: step.totalCount,
})

const exercise = (row: StudentHomeExerciseRow): HomeExercise => ({
  publicId: row.publicId,
  title: row.title,
  materialName: row.materialName,
  startedSessionPublicId: row.startedSessionPublicId,
  dueOn: row.dueOn,
  questionCount: row.questionCount,
  answeredCount: row.answeredCount,
})

async function withoutClassroom(c: AppContext, studentId: number): Promise<StudentWithoutClassroom> {
  const archived = await new StudentArchiveQuery().any({ studentId })
  const { recentRemovalAt } = await new StudentHomeQuery().lastClassroom({ studentId })
  const removedAt = recentRemovalAt && Math.floor(recentRemovalAt.getTime() / 1000)
  const { session } = c.var.cookies
  if (removedAt === null || session.get(REMOVAL_NOTICE) === removedAt) return { archived, removed: null }
  session.set(REMOVAL_NOTICE, removedAt)
  return { archived, removed: t("classroom.student_homes.show.removed") }
}
