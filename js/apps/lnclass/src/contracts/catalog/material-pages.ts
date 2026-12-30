import type { PublicCourseCardModel, PublicNamedModel } from "./level-pages.ts"

/** Un niveau publié pendant la lecture n'a ni nom ni compte : ses cartes s'affichent sans titre. */
export type MaterialLevelGroupModel = { level: { slug: string; name: string | null }; count: number | null; cards: PublicCourseCardModel[] }
export type MaterialPageModel = {
  canonical: string
  material: PublicNamedModel
  levels: (PublicNamedModel & { count: number })[]
  selectedLevel: PublicNamedModel | null
  selectedSeries: PublicNamedModel | null
  groups: MaterialLevelGroupModel[]
  totalCount: number
  page: number
  pages: number
}

type Filters = { niveau?: string | null | undefined; serie?: string | null | undefined; page?: number; after_level?: string | undefined }

/** public_material_path : les paramètres vides disparaissent, les autres vont dans l'ordre alphabétique, comme en Rails. */
export function publicMaterialPath(slug: string, { after_level, niveau, page, serie }: Filters = {}): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries({ after_level, niveau, page, serie }))
    if (value !== null && value !== undefined) query.set(name, String(value))
  return `/matieres/${encodeURIComponent(slug)}${query.size > 0 ? `?${query}` : ""}`
}
