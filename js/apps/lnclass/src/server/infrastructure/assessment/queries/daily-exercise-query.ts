import { db, sql } from "@lnclass/db"
import { DailyRotation } from "@lnclass/domain/assessment/entities/daily-rotation"
import { addDays, type CalendarDate, startOfDay, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { AudienceFilter } from "#server/infrastructure/catalog/queries/audience-filter.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"

/** "none" : les autres champs sont alors null ; tomorrowMaterialName : rempli pour "done_today". */
export type DailyExerciseRow = {
  state: "proposed" | "done_today" | "none"
  exercisePublicId: string | null
  exerciseTitle: string | null
  materialName: string | null
  materialCategory: string | null
  tomorrowMaterialName: string | null
}

/** firstDoneAt : le début de sa première session terminée, ou null ; assigned : donné dans une de ses classes. */
type Candidate = {
  publicId: string
  title: string
  slug: string
  name: string
  category: string
  position: number | null
  firstDoneAt: Date | null
  assigned: boolean
  doneToday: boolean
}
type BySubject = Map<string, Candidate[]>

const NONE: DailyExerciseRow = {
  state: "none",
  exercisePublicId: null,
  exerciseTitle: null,
  materialName: null,
  materialCategory: null,
  tomorrowMaterialName: null,
}

export class DailyExerciseQuery {
  /** today : date d'Abidjan. */
  async call(input: { studentId: number; today?: CalendarDate }): Promise<DailyExerciseRow> {
    const today = input.today ?? toCalendarDate(systemClock.now())
    const bySubject = Map.groupBy(await candidates(input.studentId, today), (candidate) => candidate.slug)
    const subjects = [...bySubject]
      .flatMap(([slug, [first]]) => (first ? [{ slug, first }] : []))
      .sort((a, b) => bySubjectRank(a.first, b.first))
      .map(({ slug }) => slug)

    const exercise = firstOpen(bySubject, subjects, today)
    if (!exercise) return NONE
    if (!exercise.doneToday) return row(exercise, "proposed", null)

    // §4.1 étape 6 : la même règle pour demain, où toute session terminée d'ici là (celle du jour comprise) est faite.
    const tomorrow = firstOpen(bySubject, subjects, addDays(today, 1))
    return row(exercise, "done_today", tomorrow?.name ?? null)
  }
}

/** §4.1 étapes 3 et 4 : la matière du tour, ou la suivante qui a un candidat ; son premier candidat. */
function firstOpen(bySubject: BySubject, subjects: string[], day: CalendarDate): Candidate | null {
  const open = new Map<string, Candidate>()
  for (const [slug, list] of bySubject) {
    const first = list.find((candidate) => isOpenOn(candidate, startOfDay(day)))
    if (first) open.set(slug, first)
  }
  const slug = DailyRotation.subjectFor({ day, subjects, withCandidates: [...open.keys()] })
  return slug === null ? null : (open.get(slug) ?? null)
}

/** ADR-0089 §4.1 étape 2 : candidat du jour qui commence à `dayStart`. */
const isOpenOn = (candidate: Candidate, dayStart: Date): boolean =>
  !candidate.assigned && (candidate.firstDoneAt === null || candidate.firstDoneAt >= dayStart)

const row = (exercise: Candidate, state: "proposed" | "done_today", tomorrowMaterialName: string | null): DailyExerciseRow => ({
  state,
  exercisePublicId: exercise.publicId,
  exerciseTitle: exercise.title,
  materialName: exercise.name,
  materialCategory: exercise.category,
  tomorrowMaterialName,
})

/** L'ordre de « Mes matières » (ADR-0090 §4.2) : materials.position, une matière sans rang après, puis le nom. */
function bySubjectRank(a: Candidate, b: Candidate): number {
  const rank = (candidate: Candidate): number => candidate.position ?? Number.POSITIVE_INFINITY
  if (rank(a) !== rank(b)) return rank(a) - rank(b)
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

/**
 * Tous les exercices publiés (ADR-0035) du niveau de ses classes, avec ce qu'il faut pour aujourd'hui et demain : une seule requête, quel
 * que soit le nombre de matières. Les matières se lisent ici, même toutes faites : le tour n'en dépend pas. Ordre du catalogue
 * (CourseCatalogQuery : niveau, puis nom du cours), puis de la fiche et de l'exercice.
 */
async function candidates(studentId: number, today: CalendarDate): Promise<Candidate[]> {
  // Le niveau de l'élève : ses classes de l'année ou, sans aucune, sa dernière classe principale ; un cours sans série vaut pour toutes.
  const audience = await new StudentAudienceQuery().call({ studentId, today })
  const [dayStart, dayEnd] = [startOfDay(today), startOfDay(addDays(today, 1))]
  return db()
    .selectFrom("exercises")
    .innerJoin("courses", "courses.id", "exercises.course_id")
    .innerJoin("materials", "materials.id", "courses.material_id")
    .innerJoin("levels", "levels.id", "courses.level_id")
    .leftJoin("essentials", "essentials.id", "exercises.essential_id")
    .where("exercises.status", "=", "published")
    .where("courses.status", "=", "published")
    .where((eb) => eb.or([eb("essentials.id", "is", null), eb("essentials.status", "=", "published")]))
    .where(AudienceFilter.courses(audience))
    .orderBy("levels.position")
    .orderBy("courses.name")
    .orderBy("courses.id")
    .orderBy("essentials.position")
    .orderBy("exercises.position")
    .orderBy("exercises.id")
    .select([
      "exercises.public_id as publicId",
      "exercises.title",
      "materials.slug",
      "materials.name",
      "materials.category",
      "materials.position",
      sql<Date | null>`(SELECT MIN(done.started_at) FROM exercise_sessions done
        WHERE done.student_id = ${studentId} AND done.status = 'completed' AND done.exercise_id = exercises.id)`.as("firstDoneAt"),
      // §4.1 étape 2 : un exercice donné dans une de ses classes est le travail de l'enseignant, jamais l'exercice du jour.
      sql<boolean>`EXISTS (SELECT 1 FROM classroom_assignments
        WHERE classroom_assignments.assignable_type = 'Exercise' AND classroom_assignments.status = 'active'
        AND classroom_assignments.assignable_id = exercises.id
        AND classroom_assignments.classroom_id IN (SELECT classroom_students.classroom_id FROM classroom_students
          JOIN classrooms ON classrooms.id = classroom_students.classroom_id
          WHERE classroom_students.student_id = ${studentId} AND classroom_students.left_at IS NULL AND classrooms.status = 'active'))`.as(
        "assigned",
      ),
      // Une remédiation (ADR-0043) n'est pas l'exercice du jour fait seul : elle ne déclenche pas « Bravo, à demain ! ».
      sql<boolean>`EXISTS (SELECT 1 FROM exercise_sessions done
        WHERE done.student_id = ${studentId} AND done.status = 'completed' AND done.exercise_id = exercises.id
        AND done.kind = 'standard' AND done.classroom_assignment_id IS NULL
        AND done.started_at >= ${dayStart} AND done.started_at < ${dayEnd})`.as("doneToday"),
    ])
    .execute()
}
