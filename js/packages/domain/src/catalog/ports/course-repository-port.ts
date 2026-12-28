import type { ContentStatus } from "../../shared/content-status.ts"
import { NaturalKey } from "../../shared/natural-key.ts"
import type { Result } from "../../shared/result.ts"
import type { Course } from "../entities/course.ts"
import type { StudentActivity } from "../entities/student-activity.ts"

export type CourseTaxonomy = { readonly levelId: number | null; readonly materialId: number | null; readonly seriesId: number | null }
/** Clé de doublon d'une leçon, en texte pour servir dans un Set ou un Map. */
export type CourseKey = string
/** La clé de doublon : même nom (sans casse, accents ni espaces), même niveau, même matière, même série. */
export const courseKey = (name: string, taxonomy: CourseTaxonomy): CourseKey =>
  JSON.stringify([NaturalKey.compact(name), taxonomy.levelId, taxonomy.materialId, taxonomy.seriesId])

export type CourseStatuses = { readonly course: ContentStatus; readonly contents: readonly ContentStatus[] }

/** Lignes supprimées ; les clés vont telles quelles au journal d'audit, que Rails relit. */
export type DeletedCourseCounts = {
  readonly courses: number
  readonly essentials: number
  readonly exercises: number
  readonly questions: number
  readonly answers: number
  readonly subjects: number
  readonly question_images: number
  readonly course_text: number
}

/** Lecture et écriture des cours, tous statuts. */
export interface CourseRepositoryPort {
  findBySlug(input: { slug: string }): Promise<Course | null>
  /** Refus : conflict { name: ["taken"] }. */
  create(input: { course: Course }): Promise<Result<Course>>
  /** Refus : conflict { name: ["taken"] }. */
  update(input: { course: Course }): Promise<Result<Course>>
  /** Pose published_at (première publication) ou archived_at. */
  transition(input: { id: number; to: ContentStatus; at: Date }): Promise<void>
  /** Clés de doublon de l'import, faites par courseKey. */
  existingKeys(): Promise<ReadonlySet<CourseKey>>
  /** Les ids des leçons existantes par courseKey, pour que l'import les réimporte. */
  idsByKey(): Promise<ReadonlyMap<CourseKey, number>>
  /** Slugs déjà pris ; un ensemble neuf à chaque appel, que l'import complète. */
  takenSlugs(): Promise<Set<string>>
  /** Les slugs par courseKey, pour retrouver une leçon qu'un import vient d'écrire. */
  slugsByKey(): Promise<ReadonlyMap<CourseKey, string>>
  /** ADR-0116 §4.4 : statuts de la leçon et de ses contenus (notions, exercices), lus sous verrou (FOR UPDATE) dans la transaction de l'appelant. */
  statusForUpdate(input: { id: number }): Promise<CourseStatuses | null>
  /** ADR-0136 : les traces d'élèves de la leçon, sans verrou (la modale de confirmation). */
  studentActivity(input: { id: number }): Promise<StudentActivity>
  /**
   * Dans la transaction de l'appelant : verrouille la leçon puis ses notions, exercices et questions (FOR UPDATE), puis lit ses traces
   * d'élèves ; null sans leçon.
   */
  lockForDeletion(input: { id: number }): Promise<StudentActivity | null>
  /**
   * Supprime la leçon et son seul contenu, après lockForDeletion. Ne touche aucune trace d'élève : s'il en restait une, la base refuse
   * et l'appelant annule.
   */
  delete(input: { id: number }): Promise<DeletedCourseCounts>
  /** ADR-0075 : [level_id, series_id] de chaque classe où un exercice du cours est assigné (assignation active). */
  assignedClassroomLevels(input: { id: number }): Promise<readonly (readonly [levelId: number, seriesId: number | null])[]>
}
