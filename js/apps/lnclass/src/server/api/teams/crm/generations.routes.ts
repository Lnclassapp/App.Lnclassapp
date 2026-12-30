import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { crmOnly, generationModel } from "./base.ts"

export default (router: Router): void => {
  router.get("/api/teams/generations/:public_id", team(), crmOnly, async (c) => {
    const generation = await new GenerationRepository().findByPublicId({ publicId: c.req.param("public_id") })
    return generation ? c.json(await generationModel(generation)) : notFound(c)
  })
}
