import { describe, expect, it } from "vitest"
import type { PromptInteraction } from "../../../src/crm/entities/briefing-prompt.ts"
import { WhatsappDraftPrompt, type WhatsappDraftPromptFields } from "../../../src/crm/entities/whatsapp-draft-prompt.ts"

const EXCHANGE: PromptInteraction = {
  occurredOn: "2026-10-30",
  kind: "call",
  outcome: "positive",
  nextStep: "Envoyer le devis",
  note: "Directrice intéressée",
}
const prompt = (fields: Partial<WhatsappDraftPromptFields> = {}) =>
  new WhatsappDraftPrompt({
    schoolId: 7,
    followUpId: 9,
    followUpPublicId: "follow-pub",
    schoolName: "Lycée Classique d'Abidjan",
    drenaName: "Abidjan 1",
    reason: "Rappeler pour le devis",
    dueOn: "2026-11-06",
    interactions: [EXCHANGE],
    ...fields,
  })
const factsOf = (built: WhatsappDraftPrompt) => built.messages[1]?.content ?? ""

describe("WhatsappDraftPrompt", () => {
  it("une consigne système qui limite à 600 caractères, puis les faits, sans numéro", () => {
    expect(prompt().messages.map(({ role }) => role)).toEqual(["system", "user"])
    expect(prompt().messages[0]?.content).toContain("600 caractères")
    expect(factsOf(prompt())).toBe(
      [
        "Établissement : Lycée Classique d'Abidjan (DRENA Abidjan 1)",
        "Relance prévue pour le 2026-11-06 : Rappeler pour le devis",
        "Derniers échanges :",
        "- 2026-10-30 appel, positif ; suite prévue : Envoyer le devis ; note : Directrice intéressée",
      ].join("\n"),
    )
    expect(factsOf(prompt())).not.toMatch(/0[157][0-9]{8}/)
  })

  it("même empreinte que Rails", () => {
    const interactions = [
      { ...EXCHANGE, nextStep: 'Envoyer "le" devis / a\u2028\u0001\u007f', note: "Directrice\nintéressée 😀" },
      { occurredOn: null, kind: "zz", outcome: "q", nextStep: " ", note: null },
    ]
    expect(prompt({ interactions }).fingerprint).toBe("0a138faa7f0879cf82ff15cb2fe14aa8a365dc60df2fed4c89d9fd57260b018e")
  })

  it("l'empreinte est stable, et change avec un fait ou avec la relance", () => {
    const { fingerprint } = prompt()
    expect(prompt().fingerprint).toBe(fingerprint)
    for (const change of [{ reason: "Autre" }, { followUpPublicId: "other" }, { dueOn: "2026-11-07" as const }])
      expect(prompt(change).fingerprint).not.toBe(fingerprint)
  })

  it("une relance sans date et un échange nu s'écrivent sans échouer", () => {
    expect(factsOf(prompt({ dueOn: null, interactions: [] }))).toContain(
      "Relance prévue pour le  : Rappeler pour le devis\nDerniers échanges :\n- aucun",
    )
    const undated = factsOf(prompt({ interactions: [{ ...EXCHANGE, occurredOn: null, nextStep: "", note: null }] }))
    expect(undated).not.toMatch(/suite prévue|note :/)
  })

  it.each([
    ["un texte seul, sans balise", "  <b>Bonjour</b>, nous avons parlé du devis.  ", "Bonjour, nous avons parlé du devis."],
    ["les sauts de ligne, pas les suites de lignes vides", "Bonjour,\n\n\n\nMerci de votre temps.", "Bonjour,\n\nMerci de votre temps."],
    ["les espaces autour des sauts de ligne", "a \n b\n\n\n\nc\r\nd\u00a0", "a\nb\n\nc\r\nd\u00a0"],
    ["sans espace, coupé à 600 caractères", "a".repeat(900), "a".repeat(600)],
    ["coupé à une limite de mot", "mot ".repeat(400), "mot ".repeat(150).trim()],
    ["limite de mot trop tôt (300) : coupé à 600", `${"a".repeat(300)} ${"b".repeat(400)}`, `${"a".repeat(300)} ${"b".repeat(299)}`],
    ["limite de mot après la moitié : coupé là", `${"a".repeat(301)}\u000b${"b".repeat(400)}`, "a".repeat(301)],
  ])("le brouillon garde %s", (_title, text, expected) => {
    expect(WhatsappDraftPrompt.compose(text)).toBe(expected)
  })

  it.each(["  \n ", "", "<br>", null])("une réponse vide est absente : %j", (text) => {
    expect(WhatsappDraftPrompt.compose(text)).toBeNull()
  })
})
