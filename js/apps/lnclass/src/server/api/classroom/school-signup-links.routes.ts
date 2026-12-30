import { redirectToHome } from "#server/http/authentication.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo } from "#server/http/responses.ts"
import { keepEntrySchool } from "#server/http/visit-session.ts"
import { SchoolSearchQuery } from "#server/infrastructure/school/queries/school-search-query.ts"

/** Une classe derrière un wifi scanne en une minute ; au-delà, 429 sans rien dire. */
const limit = rateLimit({ to: 60, withinMs: MINUTE_MS, scope: "classroom/school_links" })

export default (router: Router): void => {
  // Inconnu, inactif ou en brouillon : la même redirection, rien gardé. Un identifiant mal formé n'a pas de route : 404.
  router.get("/api/ecole/:school_public_id{[1-9A-HJ-NP-Za-km-z]{14}}", open(), limit, async (c) => {
    if (c.var.session) return redirectToHome(c)

    const school = await new SchoolSearchQuery().find({ publicId: c.req.param("school_public_id") })
    if (school) keepEntrySchool(c, school.publicId)
    return redirectTo(c, "/student")
  })
}
