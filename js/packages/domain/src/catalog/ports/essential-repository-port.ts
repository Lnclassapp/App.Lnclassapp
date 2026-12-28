import type { ContentStatus } from "../../shared/content-status.ts"
import { NaturalKey } from "../../shared/natural-key.ts"
import type { Essential } from "../entities/essential.ts"
import type { NotionPractice } from "../entities/notion-practice.ts"
import type { RawObject } from "./content-tree-writer-port.ts"

/** Clé de doublon d'une fiche, en texte pour servir dans un Set. */
export const essentialKey = (courseId: number, name: string): string => JSON.stringify([courseId, NaturalKey.normalize(name)])

/** Une notion et son entraînement, de quoi le juger et contrôler les droits. */
export type PracticeNotion = {
  readonly slug: string
  readonly name: string
  readonly status: ContentStatus
  readonly courseStatus: ContentStatus
  readonly levelId: number
  readonly seriesId: number | null
  readonly practice: NotionPractice
  /** La notion et sa leçon sont publiées. */
  readonly isReadableChainPublished: boolean
}

/** Lecture et écriture des notions (fiches), tous statuts. */
export interface EssentialRepositoryPort {
  /** Avec le statut de sa leçon (courseStatus). */
  findBySlug(input: { slug: string }): Promise<Essential | null>
  /** Verrouille la ligne jusqu'à la fin de la transaction en cours (publication contre modification). */
  lock(input: { id: number }): Promise<void>
  /** La fiche telle que l'import l'a écrite (jsonb), {} sans fiche. */
  sheetOf(input: { id: number }): Promise<RawObject>
  /** edition-lecon-equipe : écrit le nom et la fiche entière ; slug, statut et position restent. */
  correctText(input: { id: number; name: string; sheet: RawObject; at: Date }): Promise<void>
  transition(input: { id: number; to: ContentStatus; at: Date }): Promise<void>
  /** Clés de doublon (essentialKey), pour les cours donnés ou tous. */
  existingKeys(input?: { courseIds?: readonly number[] | null }): Promise<ReadonlySet<string>>
  /** Les ids des notions d'une leçon par NaturalKey.normalize(nom). */
  idsByName(input: { courseId: number }): Promise<ReadonlyMap<string, number>>
  /** Les noms tels qu'écrits, dans l'ordre de la leçon (idsByName confond ceux qui se normalisent pareil). */
  names(input: { courseId: number }): Promise<readonly string[]>
  nextPosition(input: { courseId: number }): Promise<number>
  /** Un ensemble neuf à chaque appel, que l'import complète. */
  takenSlugs(): Promise<Set<string>>
  /** statuses : les statuts de notion lisibles par l'acteur ; null si la leçon ou la notion est absente, d'un autre statut, ou sans entraînement. */
  practiceFor(input: { courseSlug: string; notionSlug: string; statuses: readonly ContentStatus[] }): Promise<PracticeNotion | null>
  /** Publication en cascade : slugs des fiches brouillon du cours, dans l'ordre du cours. */
  draftSlugs(input: { courseId: number }): Promise<readonly string[]>
}
