import { BriefingPrompt } from "@lnclass/domain/crm/entities/briefing-prompt"
import { config } from "#server/config.ts"
import { BriefingInputsQuery } from "#server/infrastructure/crm/queries/briefing-inputs-query.ts"
import { defineJob } from "../runner.ts"
import { type GenerationPayload, type GenerationPlan, performGeneration } from "./generation.ts"

export const BRIEFING = "crm/briefing"

/** Les faits d'une école, sans nom d'élève → cinq lignes à lire avant l'appel. */
export const briefingPlan: GenerationPlan = {
  model: () => config().languageModels.modelText,
  maxTokens: 400,
  async messages({ schoolId }) {
    const prompt = await new BriefingInputsQuery().call({ schoolId })
    if (!prompt) throw new Error("école absente")
    return prompt.messages
  },
  content: (text) => BriefingPrompt.summarize(text),
}

export default defineJob<GenerationPayload>({ name: BRIEFING, perform: ({ publicId }) => performGeneration(briefingPlan, publicId) })
