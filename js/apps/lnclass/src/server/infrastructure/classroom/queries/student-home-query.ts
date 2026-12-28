import { db, sql } from "@lnclass/db"
import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"
import type { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import { WeeklyStreak } from "@lnclass/domain/classroom/entities/weekly-streak"
import { addDays, type CalendarDate, startOfDay, toCalendarDate, weekday } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { RawBuilder, SqlBool } from "kysely"
import pg from "pg"
import { Medals } from "#server/infrastructure/assessment/queries/medals.ts"
import { AudienceFilter } from "#server/infrastructure/catalog/queries/audience-filter.ts"
import { NextExerciseQuery } from "#server/infrastructure/catalog/queries/next-exercise-query.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { anyId } from "#server/infrastructure/school/queries/sql.ts"
import { ActivationQuery } from "./activation-query.ts"

/** La classe principale active de l'élève, pour « Invite tes camarades ». */
export type StudentHomeActiveClassroom = { name: string; schoolName: string; linkToken: string }
/** La civilité vient du genre ; un enseignant anonymisé ne signe plus (ADR-0036). */
export type StudentHomeAssigner = { gender: string | null; lastName: string }
export type StudentHomeReviewRow = {
  essentialName: string
  essentialSlug: string
  courseSlug: string
  materialName: string
  materialSlug: string
  scorePercent: number | null
}
/**
 * startedSessionPublicId : la session à reprendre ; answeredCount sur questionCount : « 1/5 » de la session commencée (0 sans session,
 * UDR-0173) ; dueOn : l'échéance de l'assignation (ADR-0072), null sans jours de séance.
 */
export type StudentHomeExerciseRow = {
  publicId: string
  title: string
  materialName: string
  materialCategory: string
  materialSlug: string
  badgeLevel: BadgeLevel | null
  bestScorePercent: number | null
  completedCount: number
  startedSessionPublicId: string | null
  dueOn: CalendarDate | null
  exerciseType: string
  questionCount: number
  answeredCount: number
}
/**
 * medal : null pour une copie vide, presque vide ou en cours ; lastAt : la dernière activité (la fin, ou le début d'une copie en
 * cours) ; answeredCount sur questionCount : « 2/5 » d'une copie en cours.
 */
export type StudentHomeSessionRow = {
  publicId: string
  exerciseId: number
  exercisePublicId: string
  exerciseTitle: string
  materialName: string
  materialSlug: string
  scorePercent: number | null
  lastAt: Date
  medal: BadgeLevel | null
  status: "started" | "completed"
  answeredCount: number
  questionCount: number
}
export type StudentHomeGapRow = { essentialName: string; essentialSlug: string; courseSlug: string }
export type StudentHomeSubjectRow = { slug: string; name: string }
/**
 * L'élève sans classe active (UDR-0081 §3.5) : la DRENA et l'établissement de sa dernière classe principale ; recentRemovalAt : l'heure
 * du retrait qui l'en a fait sortir, s'il est récent. Tout à null sans classe passée.
 */
export type StudentHomeLastClassroom = {
  drenaPublicId: string | null
  schoolPublicId: string | null
  recentRemovalAt: Date | null
}

type NextStepFields = {
  state: "late" | "due" | "review" | "all_done" | "unassigned" | "failed"
  exercise: StudentHomeExerciseRow | null
  otherLateCount: number
  review: StudentHomeReviewRow | null
  doneCount: number
  totalCount: number
  assigner: StudentHomeAssigner | null
  recommended: StudentHomeExerciseRow | null
}

/**
 * La carte de l'accueil. state failed : sa lecture a échoué ; exercise et assigner : l'exercice à faire et qui l'a donné (late, due) ;
 * otherLateCount : les autres en retard ; doneCount, totalCount : l'assigné fait, sur l'assigné ; recommended : l'exercice conseillé
 * pour son niveau (all_done, unassigned), null s'il n'en reste aucun.
 */
export class StudentHomeNextStep {
  readonly state: NextStepFields["state"]
  readonly exercise: StudentHomeExerciseRow | null
  readonly otherLateCount: number
  readonly review: StudentHomeReviewRow | null
  readonly doneCount: number
  readonly totalCount: number
  readonly assigner: StudentHomeAssigner | null
  readonly recommended: StudentHomeExerciseRow | null

  constructor(fields: Pick<NextStepFields, "state" | "doneCount" | "totalCount"> & Partial<NextStepFields>) {
    this.state = fields.state
    this.exercise = fields.exercise ?? null
    this.otherLateCount = fields.otherLateCount ?? 0
    this.review = fields.review ?? null
    this.doneCount = fields.doneCount
    this.totalCount = fields.totalCount
    this.assigner = fields.assigner ?? null
    this.recommended = fields.recommended ?? null
  }

  /** La copie que la carte reprend : l'historique ne la montre pas une seconde fois. */
  get sessionPublicId(): string | null {
    return (this.exercise ?? this.recommended)?.startedSessionPublicId ?? null
  }
}

/**
 * lateMaterialSlugs : les matières où un exercice est en retard pour l'élève (pastille de « Mes matières ») ; subjects : celles qui ont
 * un cours publié de son niveau ; schoolPublicId : ce que le QR de la carte de classe encode ; hasTeacher : la classe a au moins un
 * enseignant ; activated : l'élève a réussi un exercice (10/20).
 */
export type StudentHomeQueryRow = {
  schoolName: string
  schoolSigle: string | null
  schoolPublicId: string
  levelName: string
  classroomName: string
  classmatesCount: number
  assignedExercises: StudentHomeExerciseRow[]
  pendingGaps: StudentHomeGapRow[]
  lateMaterialSlugs: string[]
  subjects: StudentHomeSubjectRow[]
  nextStep: StudentHomeNextStep
  hasTeacher: boolean
  activated: boolean
  streak: WeeklyStreak
}

const RECENT_SESSIONS = 10
/** Un retrait est récent pendant 7 jours, la durée de la marque « Nouveau » (ADR-0085 §4.4). */
const RECENT_REMOVAL = 7 * 86_400_000
// La dernière activité d'une copie : sa fin, ou son début si elle est en cours.
const LAST_ACTIVITY = sql<Date>`COALESCE(exercise_sessions.completed_at, exercise_sessions.started_at)`
// Une copie en cours n'est dans l'historique que si son exercice se reprend (la règle d'ActivationQuery.resume).
const RESUMABLE = sql<SqlBool>`(exercise_sessions.status = 'completed'
  OR (exercises.status = 'published' AND exercises.archived_at IS NULL AND courses.status = 'published'))`

/** L'accueil de l'élève (CL-23, TR-04, AS-36). Une instance sert un seul élève : son niveau n'est lu qu'une fois. */
export class StudentHomeQuery {
  static readonly RECENT_SESSIONS = RECENT_SESSIONS
  static readonly RECENT_REMOVAL = RECENT_REMOVAL

  #audience: Promise<LevelAudience> | undefined

  /** null : aucune classe principale active, l'élève n'a pas d'accueil. today dit si une échéance est passée. */
  async call({
    studentId,
    today = toCalendarDate(systemClock.now()),
  }: {
    studentId: number
    today?: CalendarDate
  }): Promise<StudentHomeQueryRow | null> {
    const header = await primaryClassroom(studentId)
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .select([
        "classrooms.id",
        "schools.name as schoolName",
        "schools.sigle",
        "schools.public_id as schoolPublicId",
        "levels.name as levelName",
        "classrooms.name as classroomName",
      ])
      .executeTakeFirst()
    if (!header) return null
    const { id: classroomId, sigle, ...names } = header
    const assignedExercises = await this.#assignedExercises(classroomId, studentId)
    return {
      ...names,
      schoolSigle: isBlank(sigle) ? null : sigle,
      classmatesCount: await classmatesCount(classroomId),
      assignedExercises,
      pendingGaps: await this.pendingGaps({ studentId }),
      lateMaterialSlugs: [...new Set(assignedExercises.filter((row) => isLate(row, today)).map((row) => row.materialSlug))],
      subjects: await this.levelSubjects({ studentId }),
      nextStep: await this.#nextStep(assignedExercises, classroomId, studentId, today),
      hasTeacher: await hasTeacher(classroomId),
      activated: await new ActivationQuery().isActivated({ studentId }),
      streak: await streak(studentId, today),
    }
  }

  async activeClassroom({ studentId }: { studentId: number }): Promise<StudentHomeActiveClassroom | null> {
    const row = await primaryClassroom(studentId)
      .select(["classrooms.name", "schools.name as schoolName", "classrooms.link_token as linkToken"])
      .executeTakeFirst()
    return row ?? null
  }

  /** Une lacune dont la fiche n'est plus publiée n'a plus de page à ouvrir : elle n'est pas proposée. */
  async pendingGaps({ studentId }: { studentId: number }): Promise<StudentHomeGapRow[]> {
    return pendingGaps(studentId, await this.#ownLevel(studentId))
      .orderBy("knowledge_gaps.created_at", "desc")
      .orderBy("knowledge_gaps.id", "desc")
      .select(["essentials.name as essentialName", "essentials.slug as essentialSlug", "courses.slug as courseSlug"])
      .execute()
  }

  /** La dernière adhésion principale : celle encore ouverte (classe archivée) d'abord, puis la plus récemment quittée. */
  async lastClassroom({ studentId, now = systemClock.now() }: { studentId: number; now?: Date }): Promise<StudentHomeLastClassroom> {
    const row = await db()
      .selectFrom("classroom_students")
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .innerJoin("schools", "schools.id", "classrooms.school_id")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .where("classroom_students.student_id", "=", studentId)
      .where("classroom_students.primary", "=", true)
      .orderBy("classroom_students.left_at", (order) => order.desc().nullsFirst())
      .orderBy("classroom_students.joined_at", "desc")
      .orderBy("classroom_students.id", "desc")
      .limit(1)
      .select(["drenas.public_id as drenaPublicId", "schools.public_id as schoolPublicId", "classroom_students.removed_at as removedAt"])
      .executeTakeFirst()
    if (!row) return { drenaPublicId: null, schoolPublicId: null, recentRemovalAt: null }
    const { removedAt, ...place } = row
    const isRecent = removedAt !== null && removedAt.getTime() >= now.getTime() - RECENT_REMOVAL
    return { ...place, recentRemovalAt: isRecent ? removedAt : null }
  }

  /** Une matière par cours publié du niveau de l'élève (le dernier connu, sans classe active), dans l'ordre du programme (ADR-0090 §4.2). */
  async levelSubjects({ studentId }: { studentId: number }): Promise<StudentHomeSubjectRow[]> {
    const rows = await db()
      .selectFrom("materials")
      .innerJoin("courses", "courses.material_id", "materials.id")
      .where("courses.status", "=", "published")
      .where(await this.#ownLevel(studentId))
      .distinct()
      .orderBy("materials.position", (order) => order.asc().nullsLast())
      .orderBy("materials.name")
      .select(["materials.slug", "materials.name", "materials.position"])
      .execute()
    return rows.map(({ slug, name }) => ({ slug, name }))
  }

  /** Ce que l'élève a touché, copies terminées et copies en cours ; lu seul par le cadre différé de l'activité récente. */
  async recentSessions({ studentId }: { studentId: number }): Promise<StudentHomeSessionRow[]> {
    const rows = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .where("exercise_sessions.student_id", "=", studentId)
      .where("exercise_sessions.status", "in", ["completed", "started"])
      .where(RESUMABLE)
      .where(await this.#ownLevel(studentId))
      .orderBy(LAST_ACTIVITY, "desc")
      .orderBy("exercise_sessions.id", "desc")
      .limit(RECENT_SESSIONS)
      .select([
        "exercise_sessions.public_id as publicId",
        "exercise_sessions.exercise_id as exerciseId",
        "exercises.public_id as exercisePublicId",
        "exercises.title as exerciseTitle",
        "materials.name as materialName",
        "materials.slug as materialSlug",
        "exercise_sessions.score_percent as scorePercent",
        LAST_ACTIVITY.as("lastAt"),
        Medals.EARNED_SQL.as("earned"),
        "exercise_sessions.status",
        "exercise_sessions.answered_count as answeredCount",
        "exercise_sessions.question_count as questionCount",
      ])
      .$narrowType<{ status: "started" | "completed" }>()
      .execute()
    return rows.map(({ earned, ...row }) => {
      const score = row.status === "completed" ? row.scorePercent : null
      return { ...row, medal: score === null ? null : Grading.sessionMedal(score, { earned }) }
    })
  }

  #audienceOf(studentId: number): Promise<LevelAudience> {
    this.#audience ??= new StudentAudienceQuery().call({ studentId })
    return this.#audience
  }

  /** UDR-0013, amendement du 2026-10-01 : l'accueil ne liste que des contenus que l'élève peut ouvrir, de son niveau. */
  async #ownLevel(studentId: number) {
    return AudienceFilter.courses(await this.#audienceOf(studentId))
  }

  /** ADR-0072 §4.1 : seul un exercice s'assigne ; l'index actif unique garantit une ligne par exercice. Dans l'ordre de « À faire ». */
  async #assignedExercises(classroomId: number, studentId: number): Promise<StudentHomeExerciseRow[]> {
    const assignments = await db()
      .selectFrom("classroom_assignments")
      .where("classroom_id", "=", classroomId)
      .where("status", "=", "active")
      .where("assignable_type", "=", "Exercise")
      .select(["assignable_id as exerciseId", "assigned_at as assignedAt", "due_on as dueOn"])
      .execute()
    const assignmentOf = new Map(assignments.map((assignment) => [assignment.exerciseId, assignment]))
    const exercises = await publishedExercises([...assignmentOf.keys()], await this.#ownLevel(studentId))
    const work = await workOf(
      studentId,
      exercises.map(({ id }) => id),
    )
    return exercises
      .flatMap(({ id, courseId, notionPosition, position, ...exercise }) => {
        const assignment = assignmentOf.get(id)
        if (!assignment) return []
        const row: StudentHomeExerciseRow = { ...exercise, dueOn: assignment.dueOn, ...work(id) }
        return [{ row, urgency: urgency(row, assignment.assignedAt, [courseId, notionPosition, position]) }]
      })
      .sort((a, b) => compareKeys(a.urgency, b.urgency))
      .map(({ row }) => row)
  }

  /**
   * Le premier état vrai : en retard, puis à faire, puis (rien d'ouvert) une fiche à revoir, puis les exercices assignés sont tous
   * faits, sinon rien n'est assigné ; ces deux derniers proposent l'exercice conseillé. Une lecture en échec ne casse pas l'accueil :
   * elle est rapportée, la carte devient « failed ».
   */
  async #nextStep(
    exercises: StudentHomeExerciseRow[],
    classroomId: number,
    studentId: number,
    today: CalendarDate,
  ): Promise<StudentHomeNextStep> {
    const open = exercises.filter(({ completedCount }) => completedCount === 0)
    const late = open.filter((row) => isLate(row, today))
    const counts = { doneCount: exercises.length - open.length, totalCount: exercises.length }
    try {
      const exercise = soonest(late) ?? soonest(open)
      if (exercise) {
        const assigner = await assignerOf(classroomId, exercise.publicId)
        const [state, otherLateCount] = late.length > 0 ? (["late", late.length - 1] as const) : (["due", 0] as const)
        return new StudentHomeNextStep({ state, exercise, otherLateCount, assigner, ...counts })
      }
      const review = await this.oldestReview(studentId)
      if (review) return new StudentHomeNextStep({ state: "review", review, ...counts })
      const state = exercises.length === 0 ? "unassigned" : "all_done"
      return new StudentHomeNextStep({ state, recommended: await this.#recommended(studentId), ...counts })
    } catch (error) {
      if (!(error instanceof pg.DatabaseError)) throw error
      errorReporter.report(error, { handled: true, context: { screen: "student_home", part: "next_step" } })
      return new StudentHomeNextStep({ state: "failed", doneCount: 0, totalCount: 0 })
    }
  }

  /** La fiche à revoir depuis le plus longtemps, avec la note de la session qui l'a ouverte (UDR-0119). */
  protected async oldestReview(studentId: number): Promise<StudentHomeReviewRow | null> {
    const row = await pendingGaps(studentId, await this.#ownLevel(studentId))
      .innerJoin("materials", "materials.id", "courses.material_id")
      .innerJoin("exercise_sessions", "exercise_sessions.id", "knowledge_gaps.source_session_id")
      .orderBy("knowledge_gaps.created_at")
      .orderBy("knowledge_gaps.id")
      .limit(1)
      .select([
        "essentials.name as essentialName",
        "essentials.slug as essentialSlug",
        "courses.slug as courseSlug",
        "materials.name as materialName",
        "materials.slug as materialSlug",
        "exercise_sessions.score_percent as scorePercent",
      ])
      .executeTakeFirst()
    return row ?? null
  }

  /** L'exercice conseillé du niveau (NextExerciseQuery), avec ce que la carte en dit : sa matière et sa taille. */
  async #recommended(studentId: number): Promise<StudentHomeExerciseRow | null> {
    const found = await new NextExerciseQuery().call({ studentId, audience: await this.#audienceOf(studentId) })
    if (!found) return null
    const exercise = await db()
      .selectFrom("exercises")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .where("exercises.public_id", "=", found.exercisePublicId)
      .select((eb) => [
        "materials.name as materialName",
        "materials.category as materialCategory",
        "materials.slug as materialSlug",
        "exercises.exercise_type as exerciseType",
        eb
          .selectFrom("questions")
          .whereRef("questions.exercise_id", "=", "exercises.id")
          .select(eb.fn.countAll<number>().as("count"))
          .$asScalar()
          .$notNull()
          .as("questionCount"),
      ])
      .executeTakeFirstOrThrow()
    return {
      publicId: found.exercisePublicId,
      title: found.title,
      ...exercise,
      badgeLevel: null,
      bestScorePercent: null,
      completedCount: 0,
      startedSessionPublicId: found.sessionPublicId,
      dueOn: null,
      answeredCount: found.kind === "resume" ? found.resumeNumber - 1 : 0,
    }
  }
}

const primaryClassroom = (studentId: number) =>
  db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .where("classroom_students.student_id", "=", studentId)
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .where("classrooms.status", "=", "active")

const pendingGaps = (studentId: number, ownLevel: RawBuilder<SqlBool>) =>
  db()
    .selectFrom("knowledge_gaps")
    .innerJoin("essentials", "essentials.id", "knowledge_gaps.essential_id")
    .innerJoin("courses", "courses.id", "essentials.course_id")
    .where("knowledge_gaps.student_id", "=", studentId)
    .where("knowledge_gaps.status", "=", "pending")
    .where("essentials.status", "=", "published")
    .where("courses.status", "=", "published")
    .where(ownLevel)

async function classmatesCount(classroomId: number): Promise<number> {
  const { count } = await db()
    .selectFrom("classroom_students")
    .where("classroom_id", "=", classroomId)
    .where("left_at", "is", null)
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow()
  return count
}

async function hasTeacher(classroomId: number): Promise<boolean> {
  const found = db().selectFrom("teacher_classrooms").where("classroom_id", "=", classroomId).select("id").limit(1)
  return (await found.executeTakeFirst()) !== undefined
}

/** Un exercice publié dont la fiche et le cours le sont aussi (ADR-0035) ; sans fiche, il suit celles de sa leçon. */
const publishedExercises = (ids: number[], ownLevel: RawBuilder<SqlBool>) =>
  db()
    .selectFrom("exercises")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .leftJoin("essentials", "essentials.id", "exercises.essential_id")
    .where("exercises.id", "=", anyId(ids))
    .where("exercises.status", "=", "published")
    .where("courses.status", "=", "published")
    .where(sql<SqlBool>`(essentials.id IS NULL OR essentials.status = 'published')`)
    .where(ownLevel)
    .select([
      "exercises.id",
      "exercises.public_id as publicId",
      "exercises.title",
      "materials.name as materialName",
      "materials.category as materialCategory",
      "materials.slug as materialSlug",
      "exercises.exercise_type as exerciseType",
      "courses.id as courseId",
      sql<number>`COALESCE(essentials.position, 2147483647)`.as("notionPosition"),
      "exercises.position",
    ])
    .execute()

type Work = Pick<
  StudentHomeExerciseRow,
  "badgeLevel" | "bestScorePercent" | "completedCount" | "startedSessionPublicId" | "questionCount" | "answeredCount"
>

/** Ce que l'élève a fait de chaque exercice : cinq lectures, quel que soit leur nombre. */
async function workOf(studentId: number, ids: number[]): Promise<(exerciseId: number) => Work> {
  const sessions = db().selectFrom("exercise_sessions").where("student_id", "=", studentId).where("exercise_id", "=", anyId(ids))
  const completed = await sessions
    .where("status", "=", "completed")
    .groupBy("exercise_id")
    .select((eb) => ["exercise_id", eb.fn.max("score_percent").as("best"), eb.fn.countAll<number>().as("count")])
    .execute()
  const started = await sessions.where("status", "=", "started").select(["exercise_id", "public_id", "id"]).execute()
  const questions = await db()
    .selectFrom("questions")
    .where("exercise_id", "=", anyId(ids))
    .groupBy("exercise_id")
    .select((eb) => ["exercise_id", eb.fn.countAll<number>().as("count")])
    .execute()
  const answered = await db()
    .selectFrom("question_attempts")
    .where("exercise_session_id", "=", anyId(started.map(({ id }) => id)))
    .where("unanswered", "=", false)
    .groupBy("exercise_session_id")
    .select((eb) => ["exercise_session_id", eb.fn.countAll<number>().as("count")])
    .execute()
  const badges = await db()
    .selectFrom("exercise_badges")
    .where("student_id", "=", studentId)
    .where("exercise_id", "=", anyId(ids))
    .select(["exercise_id", "level"])
    .$narrowType<{ level: BadgeLevel }>()
    .execute()
  const completedOf = new Map(completed.map((row) => [row.exercise_id, row]))
  const startedOf = new Map(started.map((row) => [row.exercise_id, row]))
  const questionsOf = new Map(questions.map((row) => [row.exercise_id, row.count]))
  const answeredOf = new Map(answered.map((row) => [row.exercise_session_id, row.count]))
  const badgeOf = new Map(badges.map((row) => [row.exercise_id, row.level]))
  return (exerciseId) => {
    const session = startedOf.get(exerciseId)
    return {
      badgeLevel: badgeOf.get(exerciseId) ?? null,
      bestScorePercent: completedOf.get(exerciseId)?.best ?? null,
      completedCount: completedOf.get(exerciseId)?.count ?? 0,
      startedSessionPublicId: session?.public_id ?? null,
      questionCount: questionsOf.get(exerciseId) ?? 0,
      answeredCount: session ? (answeredOf.get(session.id) ?? 0) : 0,
    }
  }
}

/** ADR-0072 §4.4 : en retard pour l'élève = non terminé, et l'échéance est passée ; sans échéance, jamais. */
const isLate = ({ completedCount, dueOn }: StudentHomeExerciseRow, today: CalendarDate): boolean =>
  completedCount === 0 && dueOn !== null && dueOn < today

type Key = readonly (number | string)[]

/**
 * UDR-0062 §3.2, dans cet ordre : les non terminés avant les terminés ; par échéance croissante, sans échéance après ; le plus
 * récemment assigné d'abord ; assignés au même instant, l'ordre du cours et de la fiche. Un exercice commencé ne passe pas devant un
 * exercice dû plus tôt (charte §8).
 */
const urgency = (row: StudentHomeExerciseRow, assignedAt: Date, programOrder: Key): Key => [
  row.completedCount > 0 ? 1 : 0,
  row.dueOn === null ? 1 : 0,
  row.dueOn ?? "",
  -assignedAt.getTime(),
  ...programOrder,
]

/** L'ordre des tableaux de Ruby : la première différence tranche. */
function compareKeys(a: Key, b: Key): number {
  for (const [index, left] of a.entries()) {
    const right = b[index]
    if (right !== undefined && left !== right) return left < right ? -1 : 1
  }
  return 0
}

/** L'échéance la plus proche (sans échéance en dernier) ; à égalité, une copie en cours, puis l'ordre de « À faire » que rows suit. */
function soonest(rows: StudentHomeExerciseRow[]): StudentHomeExerciseRow | null {
  const key = (row: StudentHomeExerciseRow): Key => [
    row.dueOn === null ? 1 : 0,
    row.dueOn ?? "",
    row.startedSessionPublicId === null ? 1 : 0,
  ]
  return rows.toSorted((a, b) => compareKeys(key(a), key(b)))[0] ?? null
}

/** Qui a donné l'exercice à la classe, pour « Maths · M. Kouassi ». */
async function assignerOf(classroomId: number, exercisePublicId: string): Promise<StudentHomeAssigner | null> {
  const row = await db()
    .selectFrom("classroom_assignments")
    .innerJoin("users", "users.id", "classroom_assignments.assigned_by_id")
    .where("classroom_assignments.classroom_id", "=", classroomId)
    .where("classroom_assignments.status", "=", "active")
    .where("classroom_assignments.assignable_type", "=", "Exercise")
    .where("classroom_assignments.assignable_id", "in", db().selectFrom("exercises").where("public_id", "=", exercisePublicId).select("id"))
    .select(["users.gender", "users.last_name as lastName", "users.anonymized_at"])
    .executeTakeFirst()
  return row && row.anonymized_at === null ? { gender: row.gender, lastName: row.lastName } : null
}

/** Les jours d'Abidjan de la semaine en cours où une copie a été terminée ; aucune écriture, aucun événement. */
async function streak(studentId: number, today: CalendarDate): Promise<WeeklyStreak> {
  const monday = addDays(today, -((weekday(today) + 6) % 7))
  const copies = await db()
    .selectFrom("exercise_sessions")
    .where("student_id", "=", studentId)
    .where("status", "=", "completed")
    .where("completed_at", ">=", startOfDay(monday))
    .where("completed_at", "<", startOfDay(addDays(monday, 7)))
    .select("completed_at")
    .$narrowType<{ completed_at: Date }>()
    .execute()
  return WeeklyStreak.fromDays(
    copies.map((copy) => toCalendarDate(copy.completed_at)),
    { today },
  )
}
