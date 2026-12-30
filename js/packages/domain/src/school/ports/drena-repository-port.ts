import type { Result } from "../../shared/result.ts"
import type { Drena } from "../entities/drena.ts"

/** Calculée avant l'insertion : aucun rappel ne la complète. */
export type DrenaRow = { readonly publicId: string; readonly name: string; readonly slug: string }

/** DRENA créées à l'écran ou importées ; leur slug est figé et préfixé « drena- ». */
export interface DrenaRepositoryPort {
  /** Triées par nom. */
  all(): Promise<Drena[]>
  findByPublicId(input: { publicId: string }): Promise<Drena | null>
  /** Cible d'un import d'écoles. */
  findBySlug(input: { slug: string }): Promise<Drena | null>
  /** Slug dérivé du nom à la création. Refus : conflict { name: ["taken"] }. */
  create(input: { drena: Drena }): Promise<Result<Drena>>
  /** Le slug reste figé. Refus : conflict { name: ["taken"] }. */
  update(input: { drena: Drena }): Promise<Result<Drena>>
  /** Refus : conflict { base: ["has_schools"] }. */
  delete(input: { id: number }): Promise<Result>
  /** Résolution des imports d'écoles : « drena-abidjan-1 » → 12. */
  idsBySlug(): Promise<ReadonlyMap<string, number>>
  /** Noms pris, tels qu'en base (unicité exacte de l'index). */
  takenNames(): Promise<ReadonlySet<string>>
  /** Import. Rend le nombre de lignes écrites. */
  insertMany(input: { rows: readonly DrenaRow[]; at: Date }): Promise<number>
}
