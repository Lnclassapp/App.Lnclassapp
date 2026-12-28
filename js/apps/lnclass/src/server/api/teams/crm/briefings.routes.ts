import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { RequestBriefing } from "@lnclass/domain/crm/use-cases/request-briefing"
import type { BriefingReply } from "#contracts/teams/crm/briefings.ts"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { BriefingInputsQuery } from "#server/infrastructure/crm/queries/briefing-inputs-query.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { BRIEFING } from "#server/jobs/crm/briefing.job.ts"
import { enqueue } from "#server/jobs/runner.ts"
import { crmOnly, generationLogger, generationModel } from "./base.ts"

export default (router: Router): void => {
  router.post("/api/teams/schools/:school_public_id/briefing", team(), crmOnly, async (c) => {
    const generations = new GenerationRepository()
    const result = await new RequestBriefing({
      generations,
      inputs: new BriefingInputsQuery(),
      policy: new ManageCrmPolicy(),
      logger: generationLogger,
      enqueue: (publicId) => enqueue(BRIEFING, { publicId }),
    }).call({ actor: c.var.actor, schoolPublicId: c.req.param("school_public_id") })
    if (!result.ok) {
      if (result.code === "not_found") return notFound(c)
      // 409 : une préparation est déjà en cours ; tout autre échec a son message et un 503.
      return result.code === "conflict"
        ? c.json({ errors: { base: [t("teams.crm.briefings.refused.busy")] } }, 409)
        : c.json({ errors: { base: [t("teams.crm.briefings.refused.unavailable")] } }, 503)
    }
    const { generation } = result.value
    // Relue après la demande : un travail déjà exécuté est montré fini, pas en attente.
    const current = (await generations.findByPublicId({ publicId: generation.publicId ?? "" })) ?? generation
    return c.json({ generation: await generationModel(current) } satisfies BriefingReply)
  })
}
