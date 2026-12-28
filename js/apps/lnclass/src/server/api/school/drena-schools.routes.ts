import type { DrenaSchoolRow } from "#contracts/school/drena-schools.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { notFound } from "#server/http/responses.ts"
import { SchoolOptionsQuery } from "#server/infrastructure/school/queries/school-options-query.ts"

export default (router: Router): void => {
  router.get(
    "/api/drenas/:drena_public_id/schools",
    open(),
    rateLimit({ to: 30, withinMs: MINUTE_MS, scope: "school/drena_schools" }),
    async (c) => {
      const drenaPublicId = c.req.param("drena_public_id")
      const options = new SchoolOptionsQuery()
      if (!(await options.drenas()).some(({ publicId }) => publicId === drenaPublicId)) return notFound(c)
      const schools = await options.schoolsFor({ drenaPublicId })
      return c.json(schools.map(({ publicId, name }): DrenaSchoolRow => ({ public_id: publicId, name })))
    },
  )
}
