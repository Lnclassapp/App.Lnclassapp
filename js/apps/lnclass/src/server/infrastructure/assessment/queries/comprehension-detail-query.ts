import { db } from "@lnclass/db"
import { Comprehension } from "@lnclass/domain/assessment/entities/comprehension"
import { type BadgeLevel, Grading, type Mastery } from "@lnclass/domain/assessment/entities/grading"
import { NextStep } from "@lnclass/domain/assessment/entities/next-step"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { AssignmentScores, type StudentScores } from "./assignment-scores.ts"
import { Medals } from "./medals.ts"
import { OfflinePackMark } from "./offline-pack-mark.ts"

export type ComprehensionBadge = "none" | BadgeLevel
export type TrendGroup = "progress" | "flat" | "decline"

/**
 * « 18 / 20 justes » : correct, les élèves listés qui ont juste à cette question sur leur meilleure session ; answered,
 * ceux qui l'ont faite (une tentative au plus par session et par question) ; rate, correct en pourcentage arrondi (la
 * barre), null sans tentative.
 */
export type QuestionRate = { number: number; content: string; rate: number | null; correct: number; answered: number }

/**
 * publicId : celui de l'élève, le lien vers sa fiche dans la classe (ADR-0097 §4.9) ; best : son meilleur score (sur 100) ;
 * grade : ce score ramené sur 20 (Grading.gradeOn20, ADR-0106) ; badge : sa médaille, "none" sans médaille ;
 * doneOn : la date locale de sa première session faite (« Fait le 22 oct. ») ; packDeliveredAt : la première remise du corrigé hors
 * ligne quand une copie de ce devoir l'a suivie, null sinon (UDR-0170 §3.8).
 */
export type ComprehensionStudentRow = {
  publicId: string
  displayName: string
  best: number
  grade: number
  badge: ComprehensionBadge
  doneOn: CalendarDate
  packDeliveredAt: Date | null
}

/**
 * category : la dominante si lisible, sinon null : elle choisit le prochain geste ; badgeCounts : la médaille de chaque élève qui a
 * fait l'exercice ; selected : la case filtrée, null pour tous les élèves qui l'ont fait. weakestQuestion : le numéro de la question
 * la moins réussie de toute la classe, que la case filtrée ne change pas ; null sans tentative. classQuestions : les mêmes questions
 * lues sur tous les élèves qui ont fait l'exercice, quelle que soit la case : le suivi trie « les moins réussies » de la classe.
 */
export type ComprehensionDetail = {
  done: number
  present: number
  category: Mastery | null
  readable: boolean
  badgeCounts: Record<ComprehensionBadge, number>
  trendCounts: Record<TrendGroup, number>
  selected: ComprehensionBadge | null
  questions: QuestionRate[]
  students: ComprehensionStudentRow[]
  weakestQuestion: number | null
  classQuestions: QuestionRate[]
}

type LevelsByStudent = Map<number, BadgeLevel>

// « Sans évolution » regroupe stable et stagne ; les élèves sans signe n'entrent pas dans la synthèse (ADR-0079 §4.3).
const TREND_GROUPS: Record<string, TrendGroup> = { progress: "progress", stable: "flat", stagnant: "flat", decline: "decline" }

export class ComprehensionDetailQuery {
  /** Les cinq cases du rapport : « Pas encore » (sous le Bronze) puis les paliers de Grading, du plus bas au plus haut. */
  static readonly BADGES: readonly ComprehensionBadge[] = ["none", ...Grading.BADGE_ORDER]

  /**
   * badge : une case de BADGES, ou n'importe quoi d'autre (ignoré : tous les élèves).
   * → null : assignation inconnue, archivée ou d'une autre classe.
   */
  async call(input: { classroomPublicId: string; assignmentPublicId: string; badge: string | null }): Promise<ComprehensionDetail | null> {
    const assignment = await db()
      .selectFrom("classroom_assignments")
      .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
      .where("classroom_assignments.public_id", "=", input.assignmentPublicId)
      .where("classroom_assignments.status", "=", "active")
      .where("classroom_assignments.assignable_type", "=", "Exercise")
      .where("classrooms.public_id", "=", input.classroomPublicId)
      .select([
        "classroom_assignments.classroom_id as classroomId",
        "classroom_assignments.id",
        "classroom_assignments.assignable_id as exerciseId",
      ])
      .executeTakeFirst()
    if (!assignment) return null

    const { classroomId, id, exerciseId } = assignment
    const scores = (await AssignmentScores.for({ classroomId, assignmentIds: [id] })).get(id) ?? []
    // ADR-0097 §4.5 : la médaille gagnée par une session de cette assignation ; une médaille d'une autre classe n'existe pas ici.
    const byAssignment = await Medals.byAssignment({ assignmentIds: [id], studentIds: scores.map((student) => student.studentId) })
    const medals: LevelsByStudent = byAssignment.get(id) ?? new Map()
    const { present } = await AssignmentFollowUpQuery.presentStudents(classroomId)
      .select((eb) => eb.fn.countAll<number>().as("present"))
      .executeTakeFirstOrThrow()

    const badgeOf = (student: StudentScores): ComprehensionBadge => medals.get(student.studentId) ?? "none"
    const readable = Comprehension.isReadable(scores.length)
    const selected = ComprehensionDetailQuery.BADGES.find((badge) => badge === input.badge) ?? null
    const members = selected === null ? scores : scores.filter((student) => badgeOf(student) === selected)
    const questions = await this.#questions(exerciseId, members)
    const everybody = selected === null ? questions : await this.#questions(exerciseId, scores)
    return {
      done: scores.length,
      present,
      category: readable ? dominant(scores) : null,
      readable,
      badgeCounts: tally({ none: 0, bronze: 0, silver: 0, gold: 0, diamond: 0 }, scores.map(badgeOf)),
      trendCounts: trendCounts(scores),
      selected,
      questions,
      students: await this.#students(members, medals, classroomId, id),
      weakestQuestion: NextStep.weakestQuestion(everybody.map((question) => question.rate)),
      classQuestions: everybody,
    }
  }

  /** Une requête pour les questions, une pour les tentatives des meilleures sessions des élèves listés. */
  async #questions(exerciseId: number, members: StudentScores[]): Promise<QuestionRate[]> {
    const sessionIds = members.map((member) => member.bestSessionId)
    const attempts =
      sessionIds.length === 0
        ? []
        : await db()
            .selectFrom("question_attempts")
            .where("exercise_session_id", "in", sessionIds)
            .select(["question_id as questionId", "correct"])
            .execute()
    const byQuestion = Map.groupBy(attempts, (attempt) => attempt.questionId)
    const questions = await db()
      .selectFrom("questions")
      .where("exercise_id", "=", exerciseId)
      .orderBy("position")
      .select(["id", "content"])
      .execute()
    return questions.map(({ id, content }, index) => {
      const answers = byQuestion.get(id) ?? []
      const correct = answers.filter((answer) => answer.correct).length
      const rate = answers.length === 0 ? null : Math.round((correct * 100) / answers.length)
      return { number: index + 1, content, rate, correct, answered: answers.length }
    })
  }

  /** Ordre alphabétique, jamais un classement par score (« Fait le … » : la première session faite, quel que soit son kind). */
  async #students(
    members: StudentScores[],
    medals: LevelsByStudent,
    classroomId: number,
    assignmentId: number,
  ): Promise<ComprehensionStudentRow[]> {
    const byStudent = new Map(members.map((member) => [member.studentId, member]))
    const firsts = await AssignmentFollowUpQuery.firstDone(classroomId, [assignmentId]).execute()
    const doneOn = new Map(firsts.map((first) => [first.student_id, first.done_on]))
    const delivered = await OfflinePackMark.byStudent(assignmentId)
    if (byStudent.size === 0) return []

    const users = await db()
      .selectFrom("users")
      .where("id", "in", [...byStudent.keys()])
      .orderBy("last_name")
      .orderBy("first_name")
      .orderBy("id")
      .select(["id", "public_id", "first_name", "last_name"])
      .execute()
    return users.map((user) => {
      const { best } = fetch(byStudent, user.id)
      return {
        publicId: user.public_id,
        displayName: `${user.first_name} ${user.last_name}`,
        best,
        grade: Grading.gradeOn20(best),
        badge: medals.get(user.id) ?? "none",
        doneOn: fetch(doneOn, user.id),
        packDeliveredAt: delivered.get(user.id) ?? null,
      }
    })
  }
}

const dominant = (scores: StudentScores[]): Mastery | null =>
  Comprehension.dominant(
    tally(
      { struggling: 0, fragile: 0, acquired: 0 },
      scores.map((student) => Comprehension.categoryFor(student.best)),
    ),
  )

/** Le signe compare des notes : une copie « À refaire » n'en a pas, elle ne compte pas. */
const trendCounts = (scores: StudentScores[]): Record<TrendGroup, number> =>
  tally(
    { progress: 0, flat: 0, decline: 0 },
    scores.flatMap((student) => TREND_GROUPS[Comprehension.trendFor(student.graded) ?? ""] ?? []),
  )

function tally<K extends string>(zero: Record<K, number>, values: K[]): Record<K, number> {
  const counts = { ...zero }
  for (const value of values) counts[value] += 1
  return counts
}

function fetch<V>(map: Map<number, V>, id: number): V {
  const value = map.get(id)
  if (value === undefined) throw new Error(`élève ${id} absent de la lecture`)
  return value
}
