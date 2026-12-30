import { PedagogyReportPrompt } from "@lnclass/domain/crm/entities/pedagogy-report-prompt"
import { config } from "#server/config.ts"
import { PedagogyReportQuery } from "#server/infrastructure/crm/queries/pedagogy-report-query.ts"
import { defineJob } from "../runner.ts"
import { type GenerationPayload, type GenerationPlan, performGeneration } from "./generation.ts"

export const PEDAGOGY_REPORT = "crm/pedagogy_report"

/** Les chiffres d'une école sur 30 jours, sans aucun nom → la synthèse du rapport. */
export const pedagogyReportPlan: GenerationPlan = {
  model: () => config().languageModels.modelText,
  maxTokens: 500,
  // Une école qui a perdu son activité entre-temps : le modèle n'est pas appelé.
  async messages({ schoolId }) {
    const prompt = await new PedagogyReportQuery().call({ schoolId })
    return prompt?.isActivity ? prompt.messages : null
  },
  content: (text) => PedagogyReportPrompt.summarize(text),
}

export default defineJob<GenerationPayload>({
  name: PEDAGOGY_REPORT,
  perform: ({ publicId }) => performGeneration(pedagogyReportPlan, publicId),
})
