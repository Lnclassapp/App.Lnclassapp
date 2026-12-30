import { WhatsappDraftPrompt } from "@lnclass/domain/crm/entities/whatsapp-draft-prompt"
import { config } from "#server/config.ts"
import { WhatsappDraftInputsQuery } from "#server/infrastructure/crm/queries/whatsapp-draft-inputs-query.ts"
import { defineJob } from "../runner.ts"
import { type GenerationPayload, type GenerationPlan, performGeneration } from "./generation.ts"

export const WHATSAPP_DRAFT = "crm/whatsapp_draft"

/** Une relance → un brouillon de 600 caractères au plus, relu puis envoyé par une personne. */
export const whatsappDraftPlan: GenerationPlan = {
  model: () => config().languageModels.modelText,
  maxTokens: 300,
  async messages({ followUpId }) {
    const prompt = followUpId === null ? null : await new WhatsappDraftInputsQuery().call({ id: followUpId })
    if (!prompt) throw new Error("relance absente")
    return prompt.messages
  },
  content: (text) => WhatsappDraftPrompt.compose(text),
}

export default defineJob<GenerationPayload>({
  name: WHATSAPP_DRAFT,
  perform: ({ publicId }) => performGeneration(whatsappDraftPlan, publicId),
})
