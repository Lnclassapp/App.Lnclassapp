import type { LevelClassroomsReply } from "#contracts/school/level-classrooms.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { LevelClassroomsQuery } from "#server/infrastructure/classroom/queries/level-classrooms-query.ts"

export default (router: Router): void => {
  // L'écran sait seul quelle est la classe actuelle de l'élève (« Ta classe ») : `current` n'est pas lu.
  router.get(
    "/api/schools/:school_public_id/levels/:level_slug/classrooms",
    open(),
    rateLimit({ to: 30, withinMs: MINUTE_MS, scope: "school/level_classrooms" }),
    async (c) => {
      const { school_public_id: schoolPublicId, level_slug: levelSlug } = c.req.param()
      return c.json({ classrooms: await new LevelClassroomsQuery().call({ schoolPublicId, levelSlug }) } satisfies LevelClassroomsReply)
    },
  )
}
