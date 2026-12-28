import { db } from "@lnclass/db"
import { charLength } from "@lnclass/domain/shared/natural-key"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"
import { currentSchoolYear, fullName } from "./sql.ts"

export type StudentSearchQueryRow = { displayName: string; classroomPublicId: string; classroomName: string; levelName: string }

/** Trois lettres au moins, après le traitement de la recherche (sans casse, accents ni espaces en trop). */
const MIN_LENGTH = 3
/** 20 affichés ; le 21e lu dit seulement qu'il y en a d'autres (UDR-0094 §3.2). */
const SHOWN = 20
// Les expressions des index trigrammes index_users_on_searchable_full_name et _reversed_name.
const NAMES = ["users.first_name || ' ' || users.last_name", "users.last_name || ' ' || users.first_name"]

/** La recherche d'un élève par la direction. */
export class StudentSearchQuery {
  static readonly MIN_LENGTH = MIN_LENGTH
  static readonly SHOWN = SHOWN

  static isSearchable(term: string | null): boolean {
    return charLength(TextSearch.normalize(term)) >= MIN_LENGTH
  }

  /**
   * schoolId : celui de l'acteur, jamais un paramètre. Un élève présent : adhésion principale non quittée, compte non anonymisé, classe
   * active de l'année de cet établissement. Au plus `limit`, par nom puis classe ; [] sans requête si le terme est trop court.
   */
  async call(input: { schoolId: number; term: string | null; limit?: number; schoolYear?: string }): Promise<StudentSearchQueryRow[]> {
    const { schoolId, term, limit = SHOWN + 1, schoolYear = currentSchoolYear() } = input
    if (!StudentSearchQuery.isSearchable(term)) return []

    const students = db()
      .selectFrom("users")
      .innerJoin("classroom_students", "classroom_students.student_id", "users.id")
      .innerJoin("classrooms", "classrooms.id", "classroom_students.classroom_id")
      .innerJoin("levels", "levels.id", "classrooms.level_id")
      .where("classroom_students.left_at", "is", null)
      .where("classroom_students.primary", "=", true)
      .where("users.role", "=", "student")
      .where("users.anonymized_at", "is", null)
      .where("classrooms.school_id", "=", schoolId)
      .where("classrooms.school_year", "=", schoolYear)
      .where("classrooms.status", "=", "active")
    return TextSearch.apply(students, term, { columns: NAMES })
      .orderBy("users.last_name")
      .orderBy("users.first_name")
      .orderBy("classrooms.name")
      .orderBy("users.id")
      .limit(limit)
      .select([fullName().as("displayName"), "classrooms.public_id as classroomPublicId"])
      .select(["classrooms.name as classroomName", "levels.name as levelName"])
      .execute()
  }
}
