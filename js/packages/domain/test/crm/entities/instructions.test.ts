import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { BriefingPrompt } from "../../../src/crm/entities/briefing-prompt.ts"
import { DictationPrompt } from "../../../src/crm/entities/dictation-prompt.ts"
import { PedagogyReportPrompt } from "../../../src/crm/entities/pedagogy-report-prompt.ts"
import { WhatsappDraftPrompt } from "../../../src/crm/entities/whatsapp-draft-prompt.ts"

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex")

describe("consignes envoyées aux modèles", () => {
  // Empreintes des textes de Rails : changer une consigne se décide, ce n'est jamais un effet de bord.
  it.each([
    ["briefing", BriefingPrompt.INSTRUCTIONS, "1807bcbcfeac3e639558773f3d45ed5d97c9d698fbf01ee36cb7dca59533799c"],
    ["brouillon WhatsApp", WhatsappDraftPrompt.INSTRUCTIONS, "ff3e8187d4d3328a817953793b02e3de8476e7ab5afb2b9fdc2ccaaba844b642"],
    ["rapport pédagogique", PedagogyReportPrompt.INSTRUCTIONS, "9d0845a347aece085e86d7eb1d663ed9d07a5c86823e88337d870571c310ddd6"],
    ["dictée", DictationPrompt.INSTRUCTIONS, "58f5808281d5bdbcb38954c2bcf7bdd6ef202d3bc779dfa544713f07babd3e10"],
  ])("%s : mot pour mot celle de Rails", (_title, text, expected) => {
    expect(sha256(text)).toBe(expected)
  })
})
