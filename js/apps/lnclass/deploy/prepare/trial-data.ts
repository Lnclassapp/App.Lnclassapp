// Les données d'essai, posées une seule fois après les vraies leçons : une douzaine d'élèves fictifs, leurs devoirs et leurs copies des
// derniers jours, dans la classe de l'enseignant de démonstration et dans la 3ème 8. Personne n'est réel et aucun de ces élèves ne se connecte.
import { db, sql, transaction } from "@lnclass/db"
import { SessionDaysInput } from "@lnclass/domain/classroom/dtos/session-days-input"
import { SetSessionDaysPolicy } from "@lnclass/domain/classroom/policies/set-session-days-policy"
import { AssignExerciseBatch } from "@lnclass/domain/classroom/use-cases/assign-exercise-batch"
import { SetSessionDays } from "@lnclass/domain/classroom/use-cases/set-session-days"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { addDays, type CalendarDate, startOfDay, toCalendarDate, weekday } from "@lnclass/domain/shared/calendar-date"
import { fixedClock, systemClock } from "@lnclass/domain/shared/clock"
import { base58, newPublicId } from "@lnclass/domain/shared/public-id"
import { assigningDependencies } from "#server/api/classroom/assigning.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"
import { digestPin } from "#server/infrastructure/identity/repositories/pin-digest.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { type RealExercise, realExercises } from "./real-lessons.ts"
import { expectOk, handIn, noPush, type Outcome } from "./trial-copies.ts"

/** Les numéros de reference/ : l'enseignant « complet », sa 3ème 1 et la 3ème 8. */
const TEACHER = 11
const TAUGHT_CLASSROOM = 1
const OTHER_CLASSROOM = 13
const MATHS = 1
const PHYSICS = 2

type Plan = Outcome | "not done"
type Student = { firstName: string; lastName: string; gender: "female" | "male"; results: readonly Plan[] }

/** results : un résultat par devoir, dans l'ordre des envois. */
const TAUGHT: readonly Student[] = [
  {
    firstName: "Affoué Grâce",
    lastName: "N'Dri",
    gender: "female",
    results: ["perfect", "gold", "perfect", "gold", "perfect", "gold", "perfect", "gold"],
  },
  {
    firstName: "Yao Désiré",
    lastName: "Kpangba",
    gender: "male",
    results: ["gold", "silver", "gold", "bronze", "silver", "gold", "not done", "silver"],
  },
  {
    firstName: "Mariam",
    lastName: "Fofana",
    gender: "female",
    results: ["silver", "bronze", "gold", "silver", "gold", "silver", "gold", "not done"],
  },
  {
    firstName: "Zadi Franck",
    lastName: "Gnahoré",
    gender: "male",
    results: ["bronze", "missed", "bronze", "silver", "not done", "bronze", "not done", "not done"],
  },
  {
    firstName: "Salimata",
    lastName: "Koné",
    gender: "female",
    results: ["missed", "bronze", "not done", "missed", "bronze", "not done", "bronze", "not done"],
  },
  {
    firstName: "Kouamé Junior",
    lastName: "Assi",
    gender: "male",
    results: ["not done", "missed", "not done", "not done", "missed", "not done", "not done", "not done"],
  },
]
const OTHERS: readonly Student[] = [
  { firstName: "Amenan Ruth", lastName: "Tanoh", gender: "female", results: ["gold", "perfect", "silver", "gold"] },
  { firstName: "Ibrahim", lastName: "Sangaré", gender: "male", results: ["silver", "gold", "bronze", "not done"] },
  { firstName: "Lohourignon Eve", lastName: "Séry", gender: "female", results: ["bronze", "silver", "perfect", "bronze"] },
  { firstName: "Moussa", lastName: "Dembélé", gender: "male", results: ["missed", "bronze", "not done", "not done"] },
  { firstName: "Akissi Prisca", lastName: "Aka", gender: "female", results: ["perfect", "not done", "gold", "silver"] },
  { firstName: "Guédé Marc", lastName: "Bohui", gender: "male", results: ["not done", "missed", "bronze", "not done"] },
]

export type TrialData = "already done" | "no real lessons" | "no classroom" | { students: number; assignments: number; copies: number }
type Classroom = { id: number; publicId: string; schoolId: number; levelId: number; seriesId: number | null }

/** Tout ou rien, et une seule fois : la ligne de preparation.steps part avec les données. Ce que l'équipe efface ensuite ne revient pas. */
export async function addTrialData(): Promise<TrialData> {
  await sql`CREATE TABLE IF NOT EXISTS preparation.steps (name text PRIMARY KEY, done_at timestamp NOT NULL)`.execute(db())
  return transaction(async () => {
    const now = systemClock.now()
    const marked = await sql`INSERT INTO preparation.steps VALUES ('trial-data', ${now}) ON CONFLICT DO NOTHING RETURNING name`.execute(
      db(),
    )
    if (marked.rows.length === 0) return "already done"
    const done = await write(toCalendarDate(now))
    if (typeof done === "string") await sql`DELETE FROM preparation.steps WHERE name = 'trial-data'`.execute(db())
    return done
  })
}

async function write(today: CalendarDate): Promise<TrialData> {
  const [taught, other] = [await activeClassroom(TAUGHT_CLASSROOM), await activeClassroom(OTHER_CLASSROOM)]
  if (!taught || !other) return "no classroom"
  const [maths, physics] = [await lessonExercises(taught, MATHS), await lessonExercises(taught, PHYSICS)]
  if (maths.length < 5 || physics.length < 7) return "no real lessons"

  const days = schoolDaysBefore(today, 6)
  const [first, second, last] = [days[5], days[2], days[0]] as [CalendarDate, CalendarDate, CalendarDate]
  await keepSessionDays(taught)
  const batches = [
    { on: first, exercises: maths.slice(0, 3) },
    { on: second, exercises: physics.slice(0, 3) },
    { on: last, exercises: maths.slice(3, 5) },
  ]
  let assignments = 0
  for (const { on, exercises } of batches) assignments += await assign(taught, exercises, at(on, 9))

  const homework = batches.flatMap(({ on, exercises }) => exercises.map((exercisePublicId) => ({ on, exercisePublicId })))
  // La 3ème 8 n'a pas d'enseignant : ses devoirs en cours s'il y en a, puis des exercices choisis par les élèves.
  const chosen = [...new Set([...(await currentHomework(other)).slice(0, 2), ...physics.slice(3, 7)])].slice(0, 4)
  const practice = chosen.map((exercisePublicId, index) => ({ on: days[4 - index] as CalendarDate, exercisePublicId }))

  const arrival = at(addDays(first, -2), 10)
  let copies = await fill(taught, TAUGHT, homework, arrival, today)
  copies += await fill(other, OTHERS, practice, arrival, today)
  await growIfOverfull(other)
  return { students: TAUGHT.length + OTHERS.length, assignments, copies }
}

const activeClassroom = (id: number): Promise<Classroom | undefined> =>
  db()
    .selectFrom("classrooms")
    .select(["id", "public_id as publicId", "school_id as schoolId", "level_id as levelId", "series_id as seriesId"])
    .where("id", "=", id)
    .where("status", "=", "active")
    .executeTakeFirst()

/** Avec moins de questions, aucune note ne tombe dans l'argent (trial-copies.ts). */
const ENOUGH_FOR_SILVER = 7

/** Les exercices courts, ceux d'une notion, pas déjà donnés à la classe ; d'abord ceux qui permettent toutes les médailles. */
async function lessonExercises(classroom: Classroom, materialId: number): Promise<string[]> {
  const exercises = await realExercises({ ...classroom, materialId })
  const current = new Set(await currentHomework(classroom))
  const free = exercises.filter(({ publicId, fromNotion }) => fromNotion && !current.has(publicId))
  const allMedals = (exercise: RealExercise): boolean => exercise.questionCount >= ENOUGH_FOR_SILVER
  return [...free.filter(allMedals), ...free.filter((exercise) => !allMedals(exercise))].map(({ publicId }) => publicId)
}

async function currentHomework({ id }: Classroom): Promise<string[]> {
  const rows = await db()
    .selectFrom("classroom_assignments as given")
    .innerJoin("exercises", "exercises.id", "given.assignable_id")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .select("exercises.public_id")
    .where("given.classroom_id", "=", id)
    .where("given.assignable_type", "=", "Exercise")
    .where("given.status", "=", "active")
    .where("exercises.status", "=", "published")
    .where("courses.status", "=", "published")
    .orderBy("given.id")
    .execute()
  return rows.map(({ public_id }) => public_id)
}

/** Des jours de séance déjà choisis restent ; sinon lundi et jeudi. */
async function keepSessionDays(classroom: Classroom): Promise<void> {
  const chosen = await db()
    .selectFrom("classroom_session_days")
    .select("weekday")
    .where("classroom_id", "=", classroom.id)
    .where("teacher_id", "=", TEACHER)
    .executeTakeFirst()
  if (chosen) return
  const { classrooms } = assigningDependencies()
  const dependencies = { classrooms, sessionDays: new SessionDaysRepository(), policy: new SetSessionDaysPolicy(), clock: systemClock }
  const dto = new SessionDaysInput({ classroomPublicId: classroom.publicId, weekdays: ["1", "4"] })
  expectOk(await new SetSessionDays(dependencies).call({ actor: await teacher(classroom), dto }), "jours de séance non posés")
}

async function teacher({ schoolId }: Classroom): Promise<Actor> {
  const actor = await new UserRepository().actorFor({ userId: TEACHER, currentSchoolId: schoolId })
  if (actor === null) throw new Error("l'enseignant de démonstration n'existe plus")
  return actor
}

async function assign(classroom: Classroom, exercisePublicIds: string[], date: Date): Promise<number> {
  const dependencies = { ...assigningDependencies(), clock: fixedClock(date), pushPass: noPush, eventLog: new EventLogRepository() }
  const request = { actor: await teacher(classroom), classroomPublicId: classroom.publicId, exercisePublicIds }
  const sent = await new AssignExerciseBatch(dependencies).call(request)
  return expectOk(sent, "devoir non donné").created.length
}

type Work = { on: CalendarDate; exercisePublicId: string }

/** Les élèves arrivent dans la classe, puis rendent leurs copies en fin d'après-midi, le jour même ou le lendemain. */
async function fill(
  classroom: Classroom,
  students: readonly Student[],
  work: readonly Work[],
  arrival: Date,
  today: CalendarDate,
): Promise<number> {
  let copies = 0
  for (const [rank, student] of students.entries()) {
    const actor = await enroll(classroom, student, new Date(arrival.getTime() + rank * 7 * 60_000))
    for (const [index, { on, exercisePublicId }] of work.entries()) {
      const outcome = student.results[index] ?? "not done"
      if (outcome === "not done") continue
      const nextDay = addDays(on, 1)
      const day = rank % 2 === 1 && nextDay < today ? nextDay : on
      const startedAt = new Date(at(day, 16).getTime() + (rank * 11 + (index % 3) * 35) * 60_000)
      await handIn({ actor, exercisePublicId, outcome, startedAt, minutes: 6 + ((rank + index) % 5) * 3 })
      copies += 1
    }
  }
  return copies
}

/** Sans numéro et avec un code tiré puis oublié : ce compte existe pour l'enseignant, personne ne l'ouvre. */
async function enroll({ id }: Classroom, { firstName, lastName, gender }: Student, date: Date): Promise<Actor> {
  const names = { first_name: firstName, last_name: lastName, gender }
  const closed = { public_id: newPublicId(), role: "student", contact: null, pin_digest: await digestPin(base58(32)) }
  const { id: studentId } = await db()
    .insertInto("users")
    .values({ ...names, ...closed, created_at: date, updated_at: date })
    .returning("id")
    .executeTakeFirstOrThrow()
  expectOk(await new MembershipRepository().addPrimary({ classroomId: id, studentId, via: "code", at: date }), "élève non inscrit")
  return new Actor({ userId: studentId, role: "student" })
}

/** La 3ème 8 est une classe pleine dans la démonstration (une place) : elle le reste, à son nouveau nombre d'élèves. */
async function growIfOverfull({ id }: Classroom): Promise<void> {
  await sql`UPDATE classrooms c SET max_students = members.count, updated_at = ${systemClock.now()}
    FROM (SELECT count(*)::int AS count FROM classroom_students WHERE classroom_id = ${id} AND left_at IS NULL) members
    WHERE c.id = ${id} AND c.max_students < members.count`.execute(db())
}

/** Les derniers jours d'école avant aujourd'hui, du plus récent au plus ancien. */
function schoolDaysBefore(today: CalendarDate, count: number): CalendarDate[] {
  const days: CalendarDate[] = []
  for (let day = addDays(today, -1); days.length < count; day = addDays(day, -1)) if (weekday(day) % 6 !== 0) days.push(day)
  return days
}

const at = (day: CalendarDate, hour: number): Date => new Date(startOfDay(day).getTime() + hour * 3_600_000)
