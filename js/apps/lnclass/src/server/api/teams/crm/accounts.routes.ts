import type { AccountModel } from "#contracts/teams/crm/accounts.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { SchoolsQuery } from "#server/infrastructure/school/queries/schools-query.ts"
import { crmOnly } from "./base.ts"

export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/follow-up", team(), crmOnly, async (c) => {
    const school = await new SchoolsQuery().find({ publicId: c.req.param("school_public_id") })
    return school ? c.json({ schoolPublicId: school.publicId } satisfies AccountModel) : notFound(c)
  })
}
