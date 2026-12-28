/** Ce qu'une page publique montre d'un cours : son nom et sa description, jamais son statut, son adresse ni son contenu (ADR-0099). */
export type PublicCourseCardModel = { name: string; subtitle: string | null }
export type PublicNamedModel = { slug: string; name: string }
/** count : les cours de la matière dans la page ; cards : les premiers, par nom. */
export type PublicGroupModel = { material: PublicNamedModel; count: number; cards: PublicCourseCardModel[] }

export type PublicLevelModel = PublicNamedModel & { cycle: string; count: number; series: string[] }
export type LevelPagesModel = { canonical: string; levels: PublicLevelModel[] }
export type LevelPageModel = PublicNamedModel & {
  canonical: string
  series: PublicNamedModel[]
  groups: PublicGroupModel[]
  totalCount: number
}

export const PUBLIC_LEVELS_PATH = "/niveaux"
export const publicLevelPath = (slug: string): string => `/niveaux/${encodeURIComponent(slug)}`
