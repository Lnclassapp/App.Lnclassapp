import { db } from "@lnclass/db"
import { Grading } from "@lnclass/domain/assessment/entities/grading"
import { AudienceFilter } from "#server/infrastructure/catalog/queries/audience-filter.ts"
import { NextExerciseQuery } from "#server/infrastructure/catalog/queries/next-exercise-query.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"

/**
 * Les champs de NextExerciseQueryRow (la carte « Prochain exercice » les lit), plus la matière et assigned : vrai quand l'exercice est
 * un devoir de la classe (« Donné par ta classe »).
 */
export type ActivationQueryRow = {
  kind: "resume" | "start"
  exercisePublicId: string
  title: string
  lessonName: string | null
  materialName: string
  sessionPublicId: string | null
  resumeNumber: number | null
  assigned: boolean
}

/** Ce que l'activation lit de StudentHomeQueryRow : les devoirs dans l'ordre de « À faire », les matières dans l'ordre du programme. */
export type ActivationHome = {
  readonly assignedExercises: readonly {
    readonly publicId: string
    readonly title: string
    readonly materialName: string
    readonly completedCount: number
    readonly startedSessionPublicId: string | null
  }[]
  readonly subjects: readonly { readonly slug: string; readonly name: string }[]
}

// L'élève amené par sa classe : le lien ou le code donnés par l'enseignant ou l'établissement ; « standard » a choisi seul, dans la liste.
const BROUGHT_BY_CLASS: readonly string[] = ["link", "code"]

/** Le premier exercice de l'élève qui n'en a réussi aucun. Aucun traceur (ADR-0049) : tout se lit dans les copies. */
export class ActivationQuery {
  /** null : élève activé, ou rien à lui proposer. */
  async call({ studentId, home }: { studentId: number; home: ActivationHome }): Promise<ActivationQueryRow | null> {
    if (await this.isActivated({ studentId })) return null
    return (await this.resume({ studentId })) ?? (await assignment(studentId, home)) ?? (await program(studentId, home))
  }

  /** Le moment « aha » : une copie terminée atteint la moyenne, arrondie au point sur 20 comme partout (Grading). */
  async isActivated({ studentId }: { studentId: number }): Promise<boolean> {
    const { best } = await db()
      .selectFrom("exercise_sessions")
      .where("student_id", "=", studentId)
      .where("status", "=", "completed")
      .select((eb) => eb.fn.max("score_percent").as("best"))
      .executeTakeFirstOrThrow()
    return best !== null && Grading.reaches(best, Grading.PASS_THRESHOLD)
  }

  /** Une copie rendue, quelle que soit la note : la fenêtre « Ton premier exercice » n'a plus lieu d'être. */
  async submittedCopy({ studentId }: { studentId: number }): Promise<boolean> {
    const found = await db()
      .selectFrom("exercise_sessions")
      .where("student_id", "=", studentId)
      .where("status", "=", "completed")
      .select("id")
      .limit(1)
      .executeTakeFirst()
    return found !== undefined
  }

  /** La copie de la carte, que l'historique ne montre pas une seconde fois ; null si l'élève est activé ou n'a pas de copie en cours. */
  async resumeSessionPublicId({ studentId }: { studentId: number }): Promise<string | null> {
    if (await this.isActivated({ studentId })) return null
    return (await this.resume({ studentId }))?.sessionPublicId ?? null
  }

  /** La copie en cours la plus récente, d'un exercice publié de son niveau. */
  async resume({ studentId }: { studentId: number }): Promise<ActivationQueryRow | null> {
    const audience = await new StudentAudienceQuery().call({ studentId })
    const row = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("exercises", "exercises.id", "exercise_sessions.exercise_id")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .where("exercise_sessions.student_id", "=", studentId)
      .where("exercise_sessions.status", "=", "started")
      .where("exercises.status", "=", "published")
      .where("exercises.archived_at", "is", null)
      .where("courses.status", "=", "published")
      .where(AudienceFilter.courses(audience))
      .orderBy("exercise_sessions.started_at", "desc")
      .orderBy("exercise_sessions.id", "desc")
      .limit(1)
      .select([
        "exercise_sessions.public_id as sessionPublicId",
        "exercise_sessions.answered_count as answered",
        "exercises.public_id as exercisePublicId",
        "exercises.title",
        "courses.name as lessonName",
        "materials.name as materialName",
      ])
      .executeTakeFirst()
    if (!row) return null
    const { answered, ...fields } = row
    return { kind: "resume", ...fields, resumeNumber: answered + 1, assigned: false }
  }
}

/** L'élève amené par sa classe : le premier devoir non commencé, dans l'ordre de « À faire ». */
async function assignment(studentId: number, home: ActivationHome): Promise<ActivationQueryRow | null> {
  const joinedVia = await joinedViaOf(studentId)
  if (joinedVia === null || !BROUGHT_BY_CLASS.includes(joinedVia)) return null
  const exercise = home.assignedExercises.find((row) => row.completedCount === 0 && row.startedSessionPublicId === null)
  if (!exercise) return null
  const { publicId, title, materialName } = exercise
  return {
    kind: "start",
    exercisePublicId: publicId,
    title,
    lessonName: null,
    materialName,
    sessionPublicId: null,
    resumeNumber: null,
    assigned: true,
  }
}

/** Le programme : la règle « Prochain exercice », matière par matière dans l'ordre de la grille ; la première qui en a un. */
async function program(studentId: number, home: ActivationHome): Promise<ActivationQueryRow | null> {
  const audience = await new StudentAudienceQuery().call({ studentId })
  for (const subject of home.subjects) {
    const found = await new NextExerciseQuery().call({ studentId, audience, material: subject.slug })
    if (found) return { ...found, materialName: subject.name, assigned: false }
  }
  return null
}

async function joinedViaOf(studentId: number): Promise<string | null> {
  const row = await db()
    .selectFrom("classroom_students")
    .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
    .where("classroom_students.student_id", "=", studentId)
    .where("classroom_students.primary", "=", true)
    .where("classroom_students.left_at", "is", null)
    .where("classrooms.status", "=", "active")
    .select("classroom_students.joined_via as joinedVia")
    .limit(1)
    .executeTakeFirst()
  return row?.joinedVia ?? null
}
