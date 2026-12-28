import { db, sql } from "@lnclass/db"
import type { RawBuilder } from "kysely"

/** Une matière à côté d'un nom : le nom seul quand il n'y en a qu'une, les noms courts au-delà (ADR-0103 §4.5). */
export type MaterialTag = { id: number; name: string; shortname: string; category: string; slug: string }
/** Une matière dans le JSON de TeacherMaterialsQuery.column. */
export type MaterialTuple = [id: number, name: string, shortname: string, category: string, slug: string]
/** schoolId null : toutes les listes de l'enseignant (sans rattachement, ou demande en attente). */
export type TeacherSchoolPair = { teacherId: number; schoolId: number | null }

const tagsWhere = (condition: string): RawBuilder<MaterialTuple[]> =>
  sql.raw(
    "(SELECT COALESCE(json_agg(json_build_array(m.id, m.name, m.shortname, m.category, m.slug) ORDER BY tsm.created_at, tsm.id), '[]') " +
      `FROM teacher_school_materials tsm JOIN materials m ON m.id = tsm.material_id WHERE ${condition})`,
  )

// La liste fermée des tables qui portent un enseignant et, sauf une demande en attente (toutes ses listes), son
// établissement : du SQL écrit ici, jamais composé d'une valeur reçue.
const LIST_COLUMNS = {
  teacher_schools: tagsWhere("tsm.teacher_id = teacher_schools.teacher_id AND tsm.school_id = teacher_schools.school_id"),
  teacher_school_departures: tagsWhere(
    "tsm.teacher_id = teacher_school_departures.teacher_id AND tsm.school_id = teacher_school_departures.school_id",
  ),
  school_join_requests: tagsWhere("tsm.teacher_id = school_join_requests.teacher_id"),
  messages: tagsWhere("tsm.teacher_id = messages.author_id AND tsm.school_id = messages.school_id"),
}

/** Les matières d'une liste d'enseignants, dans l'ordre d'ajout. */
export class TeacherMaterialsQuery {
  static readonly LIST_COLUMNS = LIST_COLUMNS

  /**
   * Colonne à ajouter à la requête d'une liste (aucune requête de plus) : les matières de l'enseignant de la ligne dans
   * l'établissement de la ligne. La table garde son nom dans la requête. Lue par fromJson.
   */
  static column(source: keyof typeof LIST_COLUMNS): RawBuilder<MaterialTuple[]> {
    return LIST_COLUMNS[source]
  }

  /** Sans doublon : une matière de deux établissements. */
  static fromJson(value: readonly MaterialTuple[]): MaterialTag[] {
    return uniqueById(value.map(([id, name, shortname, category, slug]) => ({ id, name, shortname, category, slug })))
  }

  /** « Physique-Chimie » ; « PC, SVT » ; null sans matière. */
  static label(tags: readonly MaterialTag[]): string | null {
    return tags.length < 2 ? (tags[0]?.name ?? null) : tags.map(({ shortname }) => shortname).join(", ")
  }

  /** Une entrée par paire distincte, dans l'ordre reçu ; une seule requête. */
  async forPairs(pairs: readonly TeacherSchoolPair[]): Promise<(TeacherSchoolPair & { tags: MaterialTag[] })[]> {
    if (pairs.length === 0) return []
    const rows = await db()
      .selectFrom("teacher_school_materials as tsm")
      .innerJoin("materials as m", "m.id", "tsm.material_id")
      .where("tsm.teacher_id", "in", [...new Set(pairs.map(({ teacherId }) => teacherId))])
      .orderBy("tsm.created_at")
      .orderBy("tsm.id")
      .select(["tsm.teacher_id", "tsm.school_id", "m.id", "m.name", "m.shortname", "m.category", "m.slug"])
      .execute()
    const distinct = new Map(pairs.map((pair) => [`${pair.teacherId}/${pair.schoolId}`, pair]))
    return [...distinct.values()].map(({ teacherId, schoolId }) => {
      const own = rows.filter((row) => row.teacher_id === teacherId && (schoolId === null || row.school_id === schoolId))
      const tags = own.map(({ id, name, shortname, category, slug }) => ({ id, name, shortname, category, slug }))
      return { teacherId, schoolId, tags: uniqueById(tags) }
    })
  }

  /** Enseignant → ses matières dans cet établissement ; [] pour un enseignant sans liste. */
  async tagsFor({ teacherIds, schoolId }: { teacherIds: readonly number[]; schoolId: number | null }): Promise<Map<number, MaterialTag[]>> {
    const lists = await this.forPairs(teacherIds.map((teacherId) => ({ teacherId, schoolId })))
    return new Map(lists.map(({ teacherId, tags }) => [teacherId, tags]))
  }
}

const uniqueById = (tags: readonly MaterialTag[]): MaterialTag[] =>
  tags.filter((tag, index) => tags.findIndex(({ id }) => id === tag.id) === index)
