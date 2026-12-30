import type { Result } from "../../shared/result.ts"
import type { Level } from "../entities/level.ts"
import type { Material } from "../entities/material.ts"
import type { Series } from "../entities/series.ts"
import type { TaxonomyLookup } from "../entities/taxonomy-lookup.ts"

/**
 * Niveaux, séries, matières et couples niveau/série. Le slug est dérivé du nom à la création, puis figé. Refus d'une écriture :
 * conflict { <champ>: ["taken"] } ; d'une suppression : conflict { base: ["referenced"] }.
 */
export interface TaxonomyRepositoryPort {
  /** Triés par position. */
  levels(): Promise<readonly Level[]>
  /** Triées par nom. */
  series(): Promise<readonly Series[]>
  /** Triées par nom. */
  materials(): Promise<readonly Material[]>
  findLevel(input: { slug: string }): Promise<Level | null>
  findSeries(input: { slug: string }): Promise<Series | null>
  findMaterial(input: { slug: string }): Promise<Material | null>
  createLevel(input: { level: Level }): Promise<Result<Level>>
  updateLevel(input: { level: Level }): Promise<Result<Level>>
  deleteLevel(input: { id: number }): Promise<Result>
  createSeries(input: { series: Series }): Promise<Result<Series>>
  updateSeries(input: { series: Series }): Promise<Result<Series>>
  deleteSeries(input: { id: number }): Promise<Result>
  createMaterial(input: { material: Material }): Promise<Result<Material>>
  updateMaterial(input: { material: Material }): Promise<Result<Material>>
  deleteMaterial(input: { id: number }): Promise<Result>
  /** Refus : conflict { base: ["already_linked"] }. */
  link(input: { levelId: number; seriesId: number; at: Date }): Promise<Result>
  /** Refusé (referenced) tant qu'une classe ou un cours utilise le couple. */
  unlink(input: { levelId: number; seriesId: number }): Promise<Result>
  lookup(): Promise<TaxonomyLookup>
}
