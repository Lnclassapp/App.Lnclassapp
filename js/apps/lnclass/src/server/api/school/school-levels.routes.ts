import type { SchoolLevelsReply } from "#contracts/school/school-levels.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { SchoolLevelsQuery } from "#server/infrastructure/school/queries/school-levels-query.ts"

export default (router: Router): void => {
  // Un établissement inconnu, inactif ou sans classe donne une liste vide, jamais une erreur.
  router.get(
    "/api/schools/:school_public_id/levels",
    open(),
    rateLimit({ to: 30, withinMs: MINUTE_MS, scope: "school/school_levels" }),
    async (c) => {
      const levels = await new SchoolLevelsQuery().call({ schoolPublicId: c.req.param("school_public_id") })
      return c.json({ levels } satisfies SchoolLevelsReply)
    },
  )
}
