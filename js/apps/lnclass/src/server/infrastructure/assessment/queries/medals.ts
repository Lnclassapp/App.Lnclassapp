import { db, sql } from "@lnclass/db"
import { type BadgeLevel, Grading } from "@lnclass/domain/assessment/entities/grading"

/** { médaille => nombre } ; un palier que l'élève n'a pas est absent. */
export type MedalCounts = Partial<Record<BadgeLevel, number>>

// Les réponses données d'une session, plus les questions du cahier de son exercice : le cahier n'a aucun champ, il compte comme répondu.
// Une question « remettre dans l'ordre » laissée telle quelle envoie un ordre : elle compte comme une réponse (UDR-0138).
const ANSWERED_SQL = sql<number>`((SELECT COUNT(*) FROM question_attempts WHERE question_attempts.exercise_session_id = exercise_sessions.id
  AND question_attempts.unanswered = FALSE) + (SELECT COUNT(*) FROM questions
  WHERE questions.exercise_id = exercise_sessions.exercise_id AND questions.question_type = 'notebook'))`
// Une session est traitée (elle est faite) dès une réponse.
const TREATED_SQL = sql<boolean>`(${ANSWERED_SQL} > 0)`
// Le plus petit score qui s'affiche 10/20 : l'arrondi reste dans Grading.
const PASS_SCORE = Array.from({ length: 101 }, (_, score) => score).findIndex((score) => Grading.reaches(score, Grading.PASS_THRESHOLD))
// Une session gagne une médaille : Grading.medalEarned, relue en SQL (UDR-0205).
const EARNED_SQL = sql<boolean>`(${TREATED_SQL} AND (exercise_sessions.score_percent >= ${sql.lit(PASS_SCORE)}
  OR ${ANSWERED_SQL} * 2 >= exercise_sessions.question_count))`

/** Une médaille lue en base : la clé de son groupe, et son palier. */
type Medal<K> = K & { level: BadgeLevel }
type Copy<K> = K & { score: number }

const rank = (level: BadgeLevel): number => Grading.BADGE_ORDER.indexOf(level)

/** Le palier monte avec la note : la meilleure note d'un groupe donne sa meilleure médaille. */
const medalsOf = <K extends object>(copies: Copy<K>[]): Medal<K>[] =>
  copies.map((copy) => ({ ...copy, level: Grading.badgeFor(copy.score) }))

/** Une médaille par clé : la plus haute. */
function highest<K>(medals: Medal<K>[], keyOf: (medal: K) => string): Medal<K>[] {
  const levels = new Map<string, Medal<K>>()
  for (const medal of medals) {
    const known = levels.get(keyOf(medal))
    if (!known || rank(medal.level) > rank(known.level)) levels.set(keyOf(medal), medal)
  }
  return [...levels.values()]
}

const increment = (counts: MedalCounts, level: BadgeLevel): MedalCounts => ({ ...counts, [level]: (counts[level] ?? 0) + 1 })

/**
 * La médaille d'un élève dans une classe est celle de sa meilleure copie qui en gagne une (EARNED_SQL) d'une assignation de la classe
 * (Grading.sessionMedal), ou à défaut la médaille enregistrée dont la session en est une (ADR-0097 §4.5). Une médaille montée
 * ailleurs (fait seul, autre classe) réécrit exercise_badges.exercise_session_id : seules les sessions la gardent ici.
 */
export const Medals = {
  ANSWERED_SQL,
  TREATED_SQL,
  PASS_SCORE,
  EARNED_SQL,

  /** → { assignment_id => { student_id => palier } } */
  async byAssignment(input: { assignmentIds: number[]; studentIds?: number[] | null }): Promise<Map<number, Map<number, BadgeLevel>>> {
    const { assignmentIds, studentIds = null } = input
    if (assignmentIds.length === 0) return new Map()

    const ofStudents = (column: "exercise_sessions.student_id" | "exercise_badges.student_id") =>
      studentIds === null ? sql<boolean>`TRUE` : sql<boolean>`${sql.ref(column)} = ANY(${studentIds})`
    const copies = await db()
      .selectFrom("exercise_sessions")
      .where("exercise_sessions.classroom_assignment_id", "in", assignmentIds)
      .where(ofStudents("exercise_sessions.student_id"))
      .where("exercise_sessions.status", "=", "completed")
      .where(EARNED_SQL)
      .groupBy(["exercise_sessions.classroom_assignment_id", "exercise_sessions.student_id"])
      .select(["exercise_sessions.classroom_assignment_id as assignmentId", "exercise_sessions.student_id as studentId"])
      .select(sql<number>`MAX(exercise_sessions.score_percent)`.as("score"))
      .$narrowType<{ assignmentId: number }>()
      .execute()
    const badges = await db()
      .selectFrom("exercise_badges")
      .innerJoin("exercise_sessions", "exercise_sessions.id", "exercise_badges.exercise_session_id")
      .where("exercise_sessions.classroom_assignment_id", "in", assignmentIds)
      .where(ofStudents("exercise_badges.student_id"))
      .select([
        "exercise_sessions.classroom_assignment_id as assignmentId",
        "exercise_badges.student_id as studentId",
        "exercise_badges.level",
      ])
      .$narrowType<{ assignmentId: number; level: BadgeLevel }>()
      .execute()
    const byAssignment = new Map<number, Map<number, BadgeLevel>>()
    for (const { assignmentId, studentId, level } of highest([...medalsOf(copies), ...badges], (m) => `${m.assignmentId}/${m.studentId}`)) {
      byAssignment.set(assignmentId, (byAssignment.get(assignmentId) ?? new Map()).set(studentId, level))
    }
    return byAssignment
  },

  /**
   * Lecture de la direction (UDR médailles §2.4) : des médailles gagnées dans une assignation de la classe, une par exercice,
   * jamais une moyenne ni un classement. Les élèves présents seuls (ADR-0065 §4). Deux requêtes, quel que soit le nombre de classes.
   * → { classroom_id => { student_id => { bronze: 2 … } } }
   */
  async byClassroom({ classroomIds }: { classroomIds: number[] }): Promise<Map<number, Map<number, MedalCounts>>> {
    if (classroomIds.length === 0) return new Map()

    const copies = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
      .innerJoin("classroom_students", (join) =>
        join
          .onRef("classroom_students.classroom_id", "=", "classroom_assignments.classroom_id")
          .onRef("classroom_students.student_id", "=", "exercise_sessions.student_id")
          .on("classroom_students.left_at", "is", null),
      )
      .innerJoin("users", (join) => join.onRef("users.id", "=", "classroom_students.student_id").on("users.anonymized_at", "is", null))
      .where("classroom_assignments.classroom_id", "in", classroomIds)
      .where("exercise_sessions.status", "=", "completed")
      .where(EARNED_SQL)
      .groupBy(["classroom_assignments.classroom_id", "exercise_sessions.student_id", "exercise_sessions.exercise_id"])
      .select([
        "classroom_assignments.classroom_id as classroomId",
        "exercise_sessions.student_id as studentId",
        "exercise_sessions.exercise_id as exerciseId",
      ])
      .select(sql<number>`MAX(exercise_sessions.score_percent)`.as("score"))
      .execute()
    const badges = await db()
      .selectFrom("exercise_badges")
      .innerJoin("exercise_sessions", "exercise_sessions.id", "exercise_badges.exercise_session_id")
      .innerJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
      .innerJoin("classroom_students", (join) =>
        join
          .onRef("classroom_students.classroom_id", "=", "classroom_assignments.classroom_id")
          .onRef("classroom_students.student_id", "=", "exercise_badges.student_id")
          .on("classroom_students.left_at", "is", null),
      )
      .innerJoin("users", (join) => join.onRef("users.id", "=", "classroom_students.student_id").on("users.anonymized_at", "is", null))
      .where("classroom_assignments.classroom_id", "in", classroomIds)
      .select([
        "classroom_assignments.classroom_id as classroomId",
        "exercise_badges.student_id as studentId",
        "exercise_badges.exercise_id as exerciseId",
        "exercise_badges.level",
      ])
      .$narrowType<{ level: BadgeLevel }>()
      .execute()
    const byClassroom = new Map<number, Map<number, MedalCounts>>()
    const medals = highest([...medalsOf(copies), ...badges], (m) => `${m.classroomId}/${m.studentId}/${m.exerciseId}`)
    for (const { classroomId, studentId, level } of medals) {
      const students = byClassroom.get(classroomId) ?? new Map<number, MedalCounts>()
      byClassroom.set(classroomId, students.set(studentId, increment(students.get(studentId) ?? {}, level)))
    }
    return byClassroom
  },

  /**
   * Les médailles gagnées dans les classes d'un établissement (anciens élèves : plus présents nulle part, d'où aucun filtre de
   * présence). → { student_id => { bronze: 2 … } }
   */
  async byStudentInSchool({ schoolId, studentIds }: { schoolId: number; studentIds: number[] }): Promise<Map<number, MedalCounts>> {
    if (studentIds.length === 0) return new Map()

    const copies = await db()
      .selectFrom("exercise_sessions")
      .innerJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
      .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
      .where("classrooms.school_id", "=", schoolId)
      .where("exercise_sessions.student_id", "in", studentIds)
      .where("exercise_sessions.status", "=", "completed")
      .where(EARNED_SQL)
      .groupBy(["exercise_sessions.student_id", "exercise_sessions.exercise_id"])
      .select(["exercise_sessions.student_id as studentId", "exercise_sessions.exercise_id as exerciseId"])
      .select(sql<number>`MAX(exercise_sessions.score_percent)`.as("score"))
      .execute()
    const badges = await db()
      .selectFrom("exercise_badges")
      .innerJoin("exercise_sessions", "exercise_sessions.id", "exercise_badges.exercise_session_id")
      .innerJoin("classroom_assignments", "classroom_assignments.id", "exercise_sessions.classroom_assignment_id")
      .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
      .where("classrooms.school_id", "=", schoolId)
      .where("exercise_badges.student_id", "in", studentIds)
      .select(["exercise_badges.student_id as studentId", "exercise_badges.exercise_id as exerciseId", "exercise_badges.level"])
      .$narrowType<{ level: BadgeLevel }>()
      .execute()
    const byStudent = new Map<number, MedalCounts>()
    for (const { studentId, level } of highest([...medalsOf(copies), ...badges], (m) => `${m.studentId}/${m.exerciseId}`)) {
      byStudent.set(studentId, increment(byStudent.get(studentId) ?? {}, level))
    }
    return byStudent
  },
}
