import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { RequestWhatsappDraft } from "@lnclass/domain/crm/use-cases/request-whatsapp-draft"
import type { NewWhatsappDraftModel, WhatsappDraftReply } from "#contracts/teams/crm/whatsapp-drafts.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { WhatsappDraftInputsQuery } from "#server/infrastructure/crm/queries/whatsapp-draft-inputs-query.ts"
import { GenerationRepository } from "#server/infrastructure/crm/repositories/generation-repository.ts"
import { WHATSAPP_DRAFT } from "#server/jobs/crm/whatsapp-draft.job.ts"
import { enqueue } from "#server/jobs/runner.ts"
import { crmOnly, generationLogger, generationModel, isAssistantConfigured, openFollowUp } from "./base.ts"

/** « Rédiger un message » sur une relance ouverte. L'application n'envoie rien : une personne relit, puis ouvre WhatsApp. */
export default (router: Router): void => {
  router.get("/api/teams/follow-ups/:follow_up_public_id/whatsapp-draft/new", team(), crmOnly, async (c) => {
    const followUpPublicId = c.req.param("follow_up_public_id")
    const followUp = await openFollowUp(followUpPublicId)
    if (!followUp) return notFound(c)
    return c.json({ followUpPublicId, reason: followUp.reason, configured: isAssistantConfigured() } satisfies NewWhatsappDraftModel)
  })

  router.post("/api/teams/follow-ups/:follow_up_public_id/whatsapp-draft", team(), crmOnly, async (c) => {
    const followUpPublicId = c.req.param("follow_up_public_id")
    if (!(await openFollowUp(followUpPublicId))) return notFound(c)

    const generations = new GenerationRepository()
    const result = await new RequestWhatsappDraft({
      generations,
      inputs: new WhatsappDraftInputsQuery(),
      policy: new ManageCrmPolicy(),
      logger: generationLogger,
      enqueue: (publicId) => enqueue(WHATSAPP_DRAFT, { publicId }),
    }).call({ actor: c.var.actor, followUpPublicId })
    if (!result.ok) {
      if (result.code === "not_found") return notFound(c)
      // conflict : un brouillon est en cours pour une autre relance de la même école ; l'écran le dit.
      return c.json({ refusal: result.code === "unavailable" ? "unavailable" : "busy" } satisfies WhatsappDraftReply)
    }
    const { generation } = result.value
    // Relue après la demande : un travail déjà exécuté est montré fini, pas en attente.
    const current = (await generations.findByPublicId({ publicId: generation.publicId ?? "" })) ?? generation
    return c.json({ generation: await generationModel(current) } satisfies WhatsappDraftReply)
  })
}
