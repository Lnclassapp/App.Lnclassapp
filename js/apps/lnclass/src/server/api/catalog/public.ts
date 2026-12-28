import type { PublicCourseCardModel, PublicGroupModel, PublicNamedModel } from "#contracts/catalog/level-pages.ts"
import { config } from "#server/config.ts"
import type { AppContext } from "#server/http/env.ts"
import type { PublicCourseCard, PublicCourseGroup } from "#server/infrastructure/catalog/queries/public-courses.ts"

/** canonical_url : une adresse absolue sur l'hôte canonique, jamais celui de la requête (ADR-0074). */
export const canonicalUrl = (path: string): string => `https://${config().canonicalHost}${path}`

/** Un filtre lu dans l'adresse. Une valeur forgée (« niveau[]=tle ») reste un texte, qui ne vaut aucun slug : 404, comme en Rails. */
export function slugQuery(c: AppContext, name: string): string | null {
  const queries = c.req.queries()
  if (Object.keys(queries).some((key) => key.startsWith(`${name}[`))) return `${name}[]`
  const value = queries[name]?.at(-1) ?? ""
  return value.trim() === "" ? null : value
}

export const toCard = ({ name, subtitle }: PublicCourseCard): PublicCourseCardModel => ({ name, subtitle })
export const toGroup = ({ material: { slug, name }, count, cards }: PublicCourseGroup): PublicGroupModel => ({
  material: { slug, name },
  count,
  cards: cards.map(toCard),
})
export const toNamed = ([slug, name]: readonly [string, string]): PublicNamedModel => ({ slug, name })
