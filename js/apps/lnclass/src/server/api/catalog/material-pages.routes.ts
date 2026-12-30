import { type MaterialPageModel, publicMaterialPath } from "#contracts/catalog/material-pages.ts"
import { presentQuery, queryParam } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { PublicMaterialQuery } from "#server/infrastructure/catalog/queries/public-material-query.ts"
import { canonicalUrl, toCard } from "./public.ts"

export default (router: Router): void => {
  // La page et la suite de ses cartes (« ?page=2&after_level=tle ») : le même modèle ; l'écran sait quel titre est déjà affiché.
  router.get("/api/matieres/:slug", open(), async (c) => {
    const result = await new PublicMaterialQuery().call({
      slug: c.req.param("slug"),
      level: presentQuery(c, "niveau"),
      series: presentQuery(c, "serie"),
      page: queryParam(c, "page") ?? null,
    })
    if (!result) return notFound(c)
    const { material, levels, selectedLevel, selectedSeries, groups, totalCount, page, pages } = result
    return c.json<MaterialPageModel>({
      canonical: canonicalUrl(publicMaterialPath(material.slug, { niveau: selectedLevel?.slug, serie: selectedSeries?.slug })),
      material: { slug: material.slug, name: material.name },
      levels: levels.map(([slug, name, count]) => ({ slug, name, count })),
      selectedLevel,
      selectedSeries,
      groups: groups.map(({ level, count, cards }) => ({ level, count, cards: cards.map(toCard) })),
      totalCount,
      page,
      pages,
    })
  })
}
