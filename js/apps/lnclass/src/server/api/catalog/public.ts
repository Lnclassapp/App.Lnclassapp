import type { PublicCourseCardModel, PublicGroupModel, PublicNamedModel } from "#contracts/catalog/level-pages.ts"
import { config } from "#server/config.ts"
import type { PublicCourseCard, PublicCourseGroup } from "#server/infrastructure/catalog/queries/public-courses.ts"

/** canonical_url : une adresse absolue sur l'hôte canonique, jamais celui de la requête (ADR-0074). */
export const canonicalUrl = (path: string): string => `https://${config().canonicalHost}${path}`

export const toCard = ({ name, subtitle }: PublicCourseCard): PublicCourseCardModel => ({ name, subtitle })
export const toGroup = ({ material: { slug, name }, count, cards }: PublicCourseGroup): PublicGroupModel => ({
  material: { slug, name },
  count,
  cards: cards.map(toCard),
})
export const toNamed = ([slug, name]: readonly [string, string]): PublicNamedModel => ({ slug, name })
