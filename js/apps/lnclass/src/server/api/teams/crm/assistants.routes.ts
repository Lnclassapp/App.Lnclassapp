import type { AssistantsModel } from "#contracts/teams/crm/assistants.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { SchoolsQuery } from "#server/infrastructure/school/queries/schools-query.ts"
import { crmOnly, isAssistantConfigured } from "./base.ts"

export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/assistant", team(), crmOnly, async (c) => {
    const school = await new SchoolsQuery().find({ publicId: c.req.param("school_public_id") })
    if (!school) return notFound(c)
    return c.json({ schoolPublicId: school.publicId, configured: isAssistantConfigured() } satisfies AssistantsModel)
  })
}
