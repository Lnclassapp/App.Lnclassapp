import { db } from "@lnclass/db"
import { ClassRemediation } from "@lnclass/domain/assessment/entities/class-remediation"
import { strip } from "@lnclass/domain/shared/natural-key"
import { AssignmentFollowUpQuery } from "#server/infrastructure/classroom/queries/assignment-follow-up-query.ts"
import { ClassroomGapsQuery } from "./classroom-gaps-query.ts"

/**
 * exercisePublicId, exerciseTitle, questionCount : l'exercice proposé (sans sa correction) ; targets : les numéros des questions
 * du devoir à reprendre ; gapCount / present : « 18 élèves sur 40 ont la lacune » ; pitfall : « Le piège à éviter » de la fiche, "" sans.
 */
export type ClassRemediationProposal = {
  exercisePublicId: string
  exerciseTitle: string
  questionCount: number
  targets: number[]
  essentialName: string
  gapCount: number
  present: number
  pitfall: string
}

export class ClassRemediationQuery {
  /**
   * rates : le taux de réussite de chaque question du devoir (QuestionRate.rate), dans l'ordre.
   * → null : assignation inconnue, devoir sans fiche, pas de droit de lire les lacunes, aucune lacune, aucune question à
   * reprendre ou aucun autre exercice publié sur la fiche (jamais de remédiation vide).
   */
  async call(input: {
    classroomPublicId: string
    assignmentPublicId: string
    rates: (number | null)[]
    showRoster: boolean
  }): Promise<ClassRemediationProposal | null> {
    const targets = ClassRemediation.targets({ rates: input.rates })
    if (!input.showRoster || targets.length === 0) return null

    const assigned = await this.#assigned(input.classroomPublicId, input.assignmentPublicId)
    if (!assigned) return null

    const gapCount = await this.#gapCount(input.classroomPublicId, assigned.courseSlug, assigned.essentialSlug)
    const exercises = await this.#candidates(assigned.essentialId)
    const pick = ClassRemediation.pick({ exercises, assignedExerciseId: assigned.exerciseId })
    if (gapCount === 0 || !pick) return null

    const { questionCount } = await db()
      .selectFrom("questions")
      .where("exercise_id", "=", pick.id)
      .select((eb) => eb.fn.countAll<number>().as("questionCount"))
      .executeTakeFirstOrThrow()
    const { present } = await AssignmentFollowUpQuery.presentStudents(assigned.classroomId)
      .select((eb) => eb.fn.countAll<number>().as("present"))
      .executeTakeFirstOrThrow()
    return {
      exercisePublicId: pick.publicId,
      exerciseTitle: pick.title,
      questionCount,
      targets,
      essentialName: assigned.essentialName,
      gapCount,
      present,
      pitfall: pitfallOf(assigned.sheet),
    }
  }

  #assigned(classroomPublicId: string, assignmentPublicId: string) {
    return db()
      .selectFrom("classroom_assignments")
      .innerJoin("classrooms", "classrooms.id", "classroom_assignments.classroom_id")
      .innerJoin("exercises", "exercises.id", "classroom_assignments.assignable_id")
      .innerJoin("essentials", "essentials.id", "exercises.essential_id")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .where("classroom_assignments.public_id", "=", assignmentPublicId)
      .where("classroom_assignments.status", "=", "active")
      .where("classroom_assignments.assignable_type", "=", "Exercise")
      .where("classrooms.public_id", "=", classroomPublicId)
      .select([
        "classroom_assignments.classroom_id as classroomId",
        "exercises.id as exerciseId",
        "essentials.id as essentialId",
        "essentials.slug as essentialSlug",
        "essentials.name as essentialName",
        "essentials.sheet",
        "courses.slug as courseSlug",
      ])
      .executeTakeFirst()
  }

  /** Les lacunes en attente de la fiche chez les élèves présents (ClassroomGapsQuery : fiche et cours publiés). */
  async #gapCount(classroomPublicId: string, courseSlug: string, essentialSlug: string): Promise<number> {
    const gaps = await new ClassroomGapsQuery().summary({ classroomPublicId, courseSlugs: [courseSlug], showRoster: true })
    return gaps?.find((gap) => gap.essentialSlug === essentialSlug)?.pendingCount ?? 0
  }

  /** Les exercices publiés de la fiche, rangés par (position, id) comme RemediationPick l'attend. */
  #candidates(essentialId: number) {
    return db()
      .selectFrom("exercises")
      .where("essential_id", "=", essentialId)
      .where("status", "=", "published")
      .orderBy("position")
      .orderBy("id")
      .select(["id", "public_id as publicId", "title", "exercise_type as exerciseType"])
      .execute()
  }
}

function pitfallOf(sheet: unknown): string {
  const pitfall = typeof sheet === "object" && sheet !== null && "pitfall" in sheet ? sheet.pitfall : null
  if (pitfall === null) return ""
  // String#strip : les blancs ASCII et NUL seulement, pas l'espace insécable.
  const text = strip(String(pitfall))
  return text.replace(/^L.erreur fréquente[ \t\r\n\f\v]*:[ \t\r\n\f\v]*/i, "")
}
