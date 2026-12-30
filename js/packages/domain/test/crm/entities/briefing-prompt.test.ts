import { describe, expect, it } from "vitest"
import { BriefingPrompt, type BriefingPromptFields, type PromptInteraction } from "../../../src/crm/entities/briefing-prompt.ts"

const EXCHANGE: PromptInteraction = {
  occurredOn: "2026-10-30",
  kind: "call",
  outcome: "positive",
  nextStep: "Envoyer le devis",
  note: "Directrice intéressée",
}
const prompt = (fields: Partial<BriefingPromptFields> = {}) =>
  new BriefingPrompt({
    schoolId: 7,
    schoolName: "Lycée Classique d'Abidjan",
    drenaName: "Abidjan 1",
    stage: "demo_done",
    accountsCount: 3,
    activeStudentsCount: 12,
    lastActivityOn: "2026-11-02",
    contactPositions: ["director", "censor"],
    interactions: [EXCHANGE],
    followUps: [{ dueOn: "2026-11-06", reason: "Rappeler pour le devis" }],
    ...fields,
  })
const factsOf = (built: BriefingPrompt) => built.messages[1]?.content ?? ""

describe("BriefingPrompt", () => {
  it("une consigne système, puis les faits de l'école en français", () => {
    expect(prompt().messages.map(({ role }) => role)).toEqual(["system", "user"])
    expect(prompt().messages[0]?.content).toContain("5 lignes")
    for (const fact of [
      "Lycée Classique d'Abidjan",
      "Abidjan 1",
      "Démo faite",
      "Envoyer le devis",
      "Directrice intéressée",
      "Rappeler pour le devis",
    ])
      expect(factsOf(prompt())).toContain(fact)
  })

  it("aucun nom de contact ni numéro n'est envoyé, seulement les fonctions", () => {
    expect(factsOf(prompt())).toContain("directeur(trice), censeur")
    expect(factsOf(prompt())).not.toMatch(/0[157][0-9]{8}/)
  })

  // Relevé sur l'entité de Rails : Rails et TypeScript doivent réutiliser les mêmes générations.
  it("mêmes faits et même empreinte que Rails, guillemets, contrôles et valeurs inconnues compris", () => {
    const built = prompt({
      contactPositions: ["director", "zork"],
      interactions: [
        { ...EXCHANGE, nextStep: 'Envoyer "le" devis / a\u2028\u0001\u007f', note: "Directrice\nintéressée 😀" },
        { occurredOn: null, kind: "zz", outcome: "q", nextStep: " ", note: null },
      ],
      followUps: [{ dueOn: "2026-11-06", reason: "Rappeler" }],
    })
    expect(built.fingerprint).toBe("daffd8b3ba049248e46611b7181d379da76d70436645f5611e534ad93f9d6c66")
    expect(factsOf(built)).toBe(
      [
        "Établissement : Lycée Classique d'Abidjan (DRENA Abidjan 1)",
        "Étape : Démo faite",
        "Usage : 3 comptes rattachés, 12 élèves actifs sur 14 jours, dernière activité : 2026-11-02",
        "Contacts (fonctions) : directeur(trice), zork",
        "Derniers échanges :",
        '- 2026-10-30 appel, positif ; suite prévue : Envoyer "le" devis / a\u2028\u0001\u007f ; note : Directrice\nintéressée 😀',
        "-  zz, q",
        "Relances ouvertes :",
        "- pour le 2026-11-06 : Rappeler",
      ].join("\n"),
    )
  })

  it("l'empreinte est stable, et change avec un seul fait", () => {
    const { fingerprint } = prompt()
    expect(fingerprint).toMatch(/^[0-9a-f]{64}$/)
    expect(prompt().fingerprint).toBe(fingerprint)
    expect(prompt({ activeStudentsCount: 13 }).fingerprint).not.toBe(fingerprint)
    expect(prompt({ interactions: [{ ...EXCHANGE, note: "Autre note" }] }).fingerprint).not.toBe(fingerprint)
  })

  it("des faits absents s'écrivent sans échouer", () => {
    const bare = factsOf(prompt({ lastActivityOn: null, contactPositions: [], interactions: [], followUps: [] }))
    expect(bare).toContain(
      "dernière activité : aucune\nContacts (fonctions) : aucun\nDerniers échanges :\n- aucun\nRelances ouvertes :\n- aucune",
    )
    const undated = factsOf(
      prompt({
        interactions: [{ ...EXCHANGE, occurredOn: null, nextStep: "", note: null }],
        followUps: [{ dueOn: null, reason: "Rappeler" }],
      }),
    )
    expect(undated).toContain("- pour le  : Rappeler")
    expect(undated).not.toMatch(/suite prévue|note :/)
  })

  it("la réponse tient en cinq lignes, sans puce, ligne vide ni balise", () => {
    expect(BriefingPrompt.summarize("- Un\n\n* Deux\n• Trois\n1. Quatre\n2) Cinq\nSix\n<b>Sept</b>")).toBe("Un\nDeux\nTrois\nQuatre\nCinq")
    expect(BriefingPrompt.summarize("<b>Sept</b>")).toBe("Sept")
    expect(BriefingPrompt.summarize("–- 1) a\r\n1.2 b\n--\n- - c\u00a0\n<a\n>d")).toBe("1) a\n2 b\n- c\u00a0\nd")
  })

  it("une ligne est coupée à 200 caractères ; une réponse vide est absente", () => {
    expect(BriefingPrompt.summarize("é😀".repeat(250))).toBe("é😀".repeat(100))
    for (const empty of ["  \n \n", "\u00a0", "", null]) expect(BriefingPrompt.summarize(empty)).toBeNull()
  })
})
