import type { HomepageModel } from "#contracts/homepage/homepage.ts"
import { config } from "#server/config.ts"
import { redirectToHome } from "#server/http/authentication.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { HomepageMaterialsQuery } from "#server/infrastructure/catalog/queries/homepage-materials-query.ts"

export default (router: Router): void => {
  // L'ouverture de l'app (« /?source=app ») est datée par le rendu de la page, avant ce renvoi.
  router.get("/api/", open(), async (c) => {
    if (c.var.session) return redirectToHome(c)
    const materials = await new HomepageMaterialsQuery().call()
    return c.json<HomepageModel>({
      materials: materials.map(([slug, name, category]) => ({ slug, name, category })),
      schoolSpace: config().pilotFlags.schoolSpaceEnabled,
    })
  })
}
